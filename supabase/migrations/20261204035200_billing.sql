-- Sandbox subscription scope is independent of merchant accounts and POS cash.
CREATE TABLE vardaan.sandbox_billing_offers (
    plan_version_id uuid PRIMARY KEY REFERENCES vardaan.plan_versions(id)
);
ALTER TABLE vardaan.sandbox_billing_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vardaan.sandbox_billing_offers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON vardaan.sandbox_billing_offers FROM PUBLIC;

-- This is a logical namespace. Cashfree credentials are never stored in PostgreSQL.
INSERT INTO vardaan.provider_accounts (provider, environment, account_ref, purpose)
VALUES ('cashfree', 'sandbox', 'vardaan-saas', 'saas');

ALTER TABLE vardaan.subscriptions ADD COLUMN checkout_key uuid, ADD COLUMN canceled_at timestamptz;
CREATE UNIQUE INDEX subscriptions_checkout_key_idx
    ON vardaan.subscriptions (organization_id, checkout_key) WHERE checkout_key IS NOT NULL;
ALTER TABLE vardaan.billing_attempts ADD COLUMN merchant_payment_id text;

CREATE ROLE vardaan_billing_commands NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE vardaan_billing_worker NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT vardaan_billing_commands TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA vardaan TO vardaan_billing_commands;
GRANT USAGE ON SCHEMA vardaan TO vardaan_billing_worker;

GRANT EXECUTE ON FUNCTION vardaan.context_uuid(text), vardaan.active_membership()
    TO vardaan_billing_commands;
GRANT SELECT ON vardaan.sandbox_billing_offers, vardaan.plans, vardaan.plan_versions, vardaan.plan_features,
    vardaan.provider_accounts TO vardaan_billing_commands;
GRANT SELECT, INSERT ON vardaan.subscriptions, vardaan.billing_invoices, vardaan.billing_attempts,
    vardaan.billing_refunds, vardaan.entitlements, vardaan.webhook_events TO vardaan_billing_commands;
GRANT UPDATE (mandate_status, status, period_start, period_end, cancel_at_period_end, canceled_at)
    ON vardaan.subscriptions TO vardaan_billing_commands;
GRANT UPDATE (status, verified_at) ON vardaan.billing_attempts TO vardaan_billing_commands;
GRANT UPDATE (status) ON vardaan.billing_refunds TO vardaan_billing_commands;
GRANT UPDATE (revoked_at) ON vardaan.entitlements TO vardaan_billing_commands;
GRANT UPDATE (processed_at) ON vardaan.webhook_events TO vardaan_billing_commands;
GRANT INSERT (organization_id, actor_membership_id, service_actor, action, resource_type, resource_key, request_id)
    ON vardaan.audit_events TO vardaan_billing_commands;

CREATE POLICY billing_offers_read ON vardaan.sandbox_billing_offers
    FOR SELECT TO vardaan_billing_commands USING (true);
CREATE POLICY billing_plans_read ON vardaan.plans FOR SELECT TO vardaan_billing_commands USING (true);
CREATE POLICY billing_plan_versions_read ON vardaan.plan_versions
    FOR SELECT TO vardaan_billing_commands USING (true);
CREATE POLICY billing_plan_features_read ON vardaan.plan_features
    FOR SELECT TO vardaan_billing_commands USING (true);
CREATE POLICY billing_account_read ON vardaan.provider_accounts FOR SELECT TO vardaan_billing_commands
    USING (provider = 'cashfree' AND environment = 'sandbox' AND account_ref = 'vardaan-saas' AND purpose = 'saas');

CREATE FUNCTION vardaan.sandbox_billing_account() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT id FROM vardaan.provider_accounts
    WHERE provider = 'cashfree' AND environment = 'sandbox' AND account_ref = 'vardaan-saas' AND purpose = 'saas';
$$;

CREATE POLICY billing_subscription_scope ON vardaan.subscriptions TO vardaan_billing_commands
    USING (provider_account_id = (SELECT vardaan.sandbox_billing_account()))
    WITH CHECK (provider_account_id = (SELECT vardaan.sandbox_billing_account()));
CREATE POLICY billing_invoice_scope ON vardaan.billing_invoices TO vardaan_billing_commands
    USING (EXISTS (
        SELECT FROM vardaan.subscriptions AS sub
        WHERE (sub.organization_id, sub.id) = (billing_invoices.organization_id, billing_invoices.subscription_id)
    ));
CREATE POLICY billing_attempt_scope ON vardaan.billing_attempts TO vardaan_billing_commands
    USING (provider_account_id = (SELECT vardaan.sandbox_billing_account()));
CREATE POLICY billing_refund_scope ON vardaan.billing_refunds TO vardaan_billing_commands
    USING (provider_account_id = (SELECT vardaan.sandbox_billing_account()));
CREATE POLICY billing_entitlement_scope ON vardaan.entitlements TO vardaan_billing_commands
    USING (EXISTS (
        SELECT FROM vardaan.subscriptions AS sub
        WHERE (sub.organization_id, sub.id) = (entitlements.organization_id, entitlements.subscription_id)
    ));
CREATE POLICY billing_webhook_scope ON vardaan.webhook_events TO vardaan_billing_commands
    USING (provider_account_id = (SELECT vardaan.sandbox_billing_account()));
CREATE POLICY billing_audit_append ON vardaan.audit_events FOR INSERT TO vardaan_billing_commands
    WITH CHECK (action LIKE 'billing.%');

CREATE FUNCTION vardaan.billing_owner()
RETURNS TABLE (organization_id uuid, member_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
BEGIN
    RETURN QUERY SELECT vardaan.context_uuid('vardaan.organization_id'), actor.membership_id
    FROM vardaan.active_membership() AS actor WHERE actor.role_code = 'owner';
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active organization owner is required for billing';
    END IF;
END;
$$;

CREATE FUNCTION vardaan.billing_audit(
    tenant uuid, actor uuid, action text, entity_type text, entity_id uuid
) RETURNS void
LANGUAGE sql SET search_path = pg_catalog AS $$
    INSERT INTO vardaan.audit_events (
        organization_id, actor_membership_id, service_actor, action, resource_type, resource_key, request_id
    ) VALUES (
        tenant, actor, CASE WHEN actor IS NULL THEN 'cashfree-sandbox' END, action, entity_type, entity_id::text,
        coalesce(vardaan.context_uuid('vardaan.request_id'), gen_random_uuid())
    );
$$;

CREATE FUNCTION vardaan.billing_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    owner_context record;
BEGIN
    SELECT * INTO STRICT owner_context FROM vardaan.billing_owner();
    RETURN jsonb_build_object(
        'plans', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'id', version.id, 'name', plan.name, 'amountMinor', version.price_minor::text,
                'currency', version.currency, 'intervalMonths', version.interval_months
            ) ORDER BY version.price_minor, plan.name, version.id)
            FROM vardaan.sandbox_billing_offers AS offer
            JOIN vardaan.plan_versions AS version ON version.id = offer.plan_version_id
            JOIN vardaan.plans AS plan ON plan.id = version.plan_id
            WHERE version.price_minor > 0 AND version.currency = 'INR' AND version.interval_months BETWEEN 1 AND 12
        ), '[]'::jsonb),
        'subscription', (
            SELECT jsonb_build_object(
                'id', sub.id, 'planId', sub.plan_version_id, 'checkoutKey', sub.checkout_key, 'status', CASE WHEN sub.status = 'active' AND sub.period_end <= statement_timestamp()
                                       THEN 'past_due' ELSE sub.status END,
                'mandateStatus', sub.mandate_status, 'periodEnd', sub.period_end,
                'cancelAtPeriodEnd', sub.cancel_at_period_end
            )
            FROM vardaan.subscriptions AS sub
            WHERE sub.organization_id = owner_context.organization_id
            ORDER BY sub.created_at DESC, sub.id DESC LIMIT 1
        ),
        'payments', coalesce((
            SELECT jsonb_agg(jsonb_build_object(
                'id', paid.id, 'amountMinor', paid.amount_minor::text,
                'refundableMinor', paid.remaining::text, 'status', paid.status, 'currency', paid.currency, 'paidAt', paid.verified_at
            ) ORDER BY paid.verified_at DESC, paid.id)
            FROM (
                SELECT attempt.id, attempt.amount_minor, attempt.currency, attempt.verified_at, attempt.status,
                    CASE WHEN attempt.status = 'paid' THEN greatest(attempt.amount_minor - coalesce((
                        SELECT sum(refund.amount_minor) FROM vardaan.billing_refunds AS refund
                        WHERE (refund.organization_id, refund.billing_attempt_id) = (attempt.organization_id, attempt.id)
                          AND refund.status <> 'failed'
                    ), 0), 0) ELSE 0 END AS remaining
                FROM vardaan.billing_attempts AS attempt
                WHERE attempt.organization_id = owner_context.organization_id
                ORDER BY attempt.verified_at DESC, attempt.id LIMIT 50
            ) AS paid
        ), '[]'::jsonb)
    );
END;
$$;

CREATE FUNCTION vardaan.reserve_billing_checkout(plan uuid, request_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    owner_context record;
    sub vardaan.subscriptions%ROWTYPE;
    offer record;
    new_id uuid := gen_random_uuid();
BEGIN
    SELECT * INTO STRICT owner_context FROM vardaan.billing_owner();
    IF plan IS NULL OR request_key IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A plan and request key are required';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('billing-checkout:' || owner_context.organization_id::text, 7408));

    SELECT * INTO sub FROM vardaan.subscriptions AS candidate
    WHERE candidate.organization_id = owner_context.organization_id AND candidate.checkout_key = request_key;

    IF FOUND THEN
        IF sub.plan_version_id <> plan THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Checkout key already used for another plan';
        END IF;
    ELSE
        IF EXISTS (
            SELECT FROM vardaan.subscriptions AS existing
            WHERE existing.organization_id = owner_context.organization_id
              AND existing.status IN ('pending', 'active', 'past_due', 'trialing')
        ) THEN
            RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Resolve the current subscription before creating another';
        END IF;
        SELECT version.*, named.name AS plan_name INTO offer
        FROM vardaan.sandbox_billing_offers AS listed
        JOIN vardaan.plan_versions AS version ON version.id = listed.plan_version_id
        JOIN vardaan.plans AS named ON named.id = version.plan_id
        WHERE listed.plan_version_id = plan AND version.currency = 'INR' AND version.price_minor > 0
          AND version.interval_months BETWEEN 1 AND 12;
        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'The sandbox plan is unavailable';
        END IF;

        INSERT INTO vardaan.subscriptions (
            organization_id, id, plan_version_id, provider_account_id, provider_subscription_id,
            currency, mandate_status, status, checkout_key
        ) VALUES (
            owner_context.organization_id, new_id, plan, vardaan.sandbox_billing_account(),
            'vardaan_' || replace(new_id::text, '-', ''), offer.currency, 'pending', 'pending', request_key
        ) RETURNING * INTO sub;
        PERFORM vardaan.billing_audit(owner_context.organization_id, owner_context.member_id,
            'billing.checkout_reserved', 'subscription', sub.id);
    END IF;
    SELECT version.*, named.name AS plan_name INTO STRICT offer
    FROM vardaan.plan_versions AS version
    JOIN vardaan.plans AS named ON named.id = version.plan_id WHERE version.id = sub.plan_version_id;

    RETURN jsonb_build_object('id', sub.id, 'providerId', sub.provider_subscription_id,
        'planName', offer.plan_name, 'amountMinor', offer.price_minor::text,
        'intervalMonths', offer.interval_months, 'currency', sub.currency);
END;
$$;

CREATE FUNCTION vardaan.billing_cancel_context() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    owner_context record;
    sub vardaan.subscriptions%ROWTYPE;
BEGIN
    SELECT * INTO STRICT owner_context FROM vardaan.billing_owner();
    SELECT * INTO sub FROM vardaan.subscriptions AS candidate
    WHERE candidate.organization_id = owner_context.organization_id
    ORDER BY candidate.created_at DESC, candidate.id DESC LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'An eligible subscription was not found';
    END IF;
    RETURN jsonb_build_object('id', sub.id, 'providerId', sub.provider_subscription_id,
        'alreadyCancelled', sub.cancel_at_period_end);
END;
$$;

CREATE FUNCTION vardaan.billing_mark_cancelled(id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    owner_context record;
BEGIN
    SELECT * INTO STRICT owner_context FROM vardaan.billing_owner();
    UPDATE vardaan.subscriptions AS sub
    SET cancel_at_period_end = true, status = 'canceled', mandate_status = 'revoked', canceled_at = statement_timestamp()
    WHERE sub.organization_id = owner_context.organization_id AND sub.id = billing_mark_cancelled.id
      AND NOT sub.cancel_at_period_end;
    IF FOUND THEN
        PERFORM vardaan.billing_audit(owner_context.organization_id, owner_context.member_id,
            'billing.subscription_cancelled', 'subscription', id);
    END IF;
END;
$$;

CREATE FUNCTION vardaan.claim_billing_event(key text, digest bytea, event_type text) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
    account uuid := vardaan.sandbox_billing_account();
    claimed_event uuid;
BEGIN
    IF key IS NULL OR char_length(key) NOT BETWEEN 1 AND 300
       OR digest IS NULL OR octet_length(digest) <> 32
       OR event_type IS NULL OR char_length(event_type) NOT BETWEEN 1 AND 100
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid sandbox event metadata';
    END IF;
    INSERT INTO vardaan.webhook_events (provider_account_id, dedupe_key, body_digest, event_type, verified_at)
    VALUES (account, key, digest, event_type, statement_timestamp())
    ON CONFLICT (provider_account_id, dedupe_key) DO NOTHING
    RETURNING id INTO claimed_event;
    IF claimed_event IS NULL AND NOT EXISTS (
        SELECT FROM vardaan.webhook_events AS previous_event
        WHERE previous_event.provider_account_id = account AND previous_event.dedupe_key = key
          AND previous_event.body_digest = digest AND previous_event.event_type = claim_billing_event.event_type
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Conflicting payload for a sandbox event key';
    END IF;
    RETURN claimed_event;
END;
$$;

CREATE FUNCTION vardaan.billing_apply_verified(
    event_key text, digest bytea, event_type text, subscription_provider_id text,
    merchant_payment_id text, provider_payment_id text, payment_status text, amount_minor bigint,
    scheduled_at timestamptz, mandate_status text, subscription_amount_minor bigint, subscription_interval_months integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    sub vardaan.subscriptions%ROWTYPE;
    updated_sub vardaan.subscriptions%ROWTYPE;
    attempt vardaan.billing_attempts%ROWTYPE;
    catalog_offer vardaan.plan_versions%ROWTYPE;
    starts timestamptz;
    ends timestamptz;
    claimed_event uuid;
    invoice uuid;
    mandate_changed boolean;
    next_status text;
    attempt_key text;
BEGIN
    IF subscription_provider_id IS NULL OR char_length(subscription_provider_id) NOT BETWEEN 1 AND 120
       OR (mandate_status IS NOT NULL AND mandate_status NOT IN ('pending', 'authorized', 'revoked'))
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid verified sandbox subscription data';
    END IF;

    IF payment_status IS NOT NULL THEN
        IF payment_status NOT IN ('pending', 'failed', 'paid')
           OR provider_payment_id IS NULL OR char_length(provider_payment_id) NOT BETWEEN 1 AND 120
           OR merchant_payment_id IS NULL OR char_length(merchant_payment_id) NOT BETWEEN 1 AND 120
           OR amount_minor IS NULL OR amount_minor <= 0
           OR scheduled_at IS NULL OR NOT isfinite(scheduled_at)
        THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Verified charge data is incomplete';
        END IF;
    ELSIF num_nonnulls(provider_payment_id, merchant_payment_id, amount_minor, scheduled_at) <> 0
          OR mandate_status IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'A mandate-only event cannot include charge data';
    END IF;

    claimed_event := vardaan.claim_billing_event(event_key, digest, event_type);
    IF claimed_event IS NULL THEN RETURN false; END IF;

    SELECT * INTO sub FROM vardaan.subscriptions AS candidate
    WHERE candidate.provider_account_id = vardaan.sandbox_billing_account()
      AND candidate.provider_subscription_id = subscription_provider_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Sandbox subscription does not exist';
    END IF;

    SELECT * INTO STRICT catalog_offer FROM vardaan.plan_versions AS version WHERE version.id = sub.plan_version_id;
    IF subscription_amount_minor IS DISTINCT FROM catalog_offer.price_minor
       OR subscription_interval_months IS DISTINCT FROM catalog_offer.interval_months
       OR sub.currency <> 'INR'
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Verified subscription terms do not match the reserved plan';
    END IF;

    IF mandate_status IS NOT NULL THEN
        UPDATE vardaan.subscriptions AS candidate
        SET mandate_status = billing_apply_verified.mandate_status,
            status = CASE WHEN billing_apply_verified.mandate_status = 'revoked' THEN 'canceled' ELSE candidate.status END,
            cancel_at_period_end = candidate.cancel_at_period_end OR billing_apply_verified.mandate_status = 'revoked',
            canceled_at = CASE WHEN billing_apply_verified.mandate_status = 'revoked'
                THEN coalesce(candidate.canceled_at, statement_timestamp()) ELSE candidate.canceled_at END
        WHERE (candidate.organization_id, candidate.id) = (sub.organization_id, sub.id)
          AND candidate.mandate_status <> 'revoked'
          AND candidate.mandate_status <> billing_apply_verified.mandate_status
          AND (candidate.mandate_status <> 'authorized' OR billing_apply_verified.mandate_status = 'revoked')
        RETURNING * INTO updated_sub;
        mandate_changed := FOUND;
        IF mandate_changed THEN
            sub := updated_sub;
            PERFORM vardaan.billing_audit(sub.organization_id, NULL,
                'billing.mandate_reconciled', 'subscription', sub.id);
        END IF;
    END IF;

    IF payment_status IS NOT NULL THEN
        IF amount_minor <> catalog_offer.price_minor THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Verified charge amount does not match the reserved plan';
        END IF;
        starts := date_trunc('day', scheduled_at, 'Asia/Kolkata');
        ends := ((starts AT TIME ZONE 'Asia/Kolkata') + make_interval(months => catalog_offer.interval_months))
            AT TIME ZONE 'Asia/Kolkata';

        -- The subscription lock serializes attempts and invoice allocation across payments for the period.
        SELECT existing.id INTO invoice FROM vardaan.billing_invoices AS existing
        WHERE (existing.organization_id, existing.subscription_id, existing.period_start) =
            (sub.organization_id, sub.id, starts);
        IF NOT FOUND THEN
            invoice := gen_random_uuid();
            INSERT INTO vardaan.billing_invoices (
                organization_id, id, subscription_id, currency, invoice_number, period_start, period_end, amount_minor
            ) VALUES (
                sub.organization_id, invoice, sub.id, sub.currency, 'SAAS-SBX-' || replace(invoice::text, '-', ''),
                starts, ends, amount_minor
            );
        END IF;
        attempt_key := 'cf-sbx:' || billing_apply_verified.provider_payment_id;
        SELECT * INTO attempt FROM vardaan.billing_attempts AS existing
        WHERE existing.provider_account_id = sub.provider_account_id
          AND existing.provider_payment_id = billing_apply_verified.provider_payment_id;
        IF FOUND THEN
            IF (attempt.organization_id, attempt.subscription_id, attempt.invoice_id, attempt.merchant_payment_id)
                IS DISTINCT FROM (sub.organization_id, sub.id, invoice, billing_apply_verified.merchant_payment_id)
            THEN
                RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Charge does not match its existing subscription and period';
            END IF;
            IF attempt.status <> 'paid' AND (payment_status = 'paid'
                    OR (attempt.status = 'pending' AND payment_status = 'failed')) THEN
                UPDATE vardaan.billing_attempts AS existing
                SET status = payment_status, verified_at = statement_timestamp()
                WHERE (existing.organization_id, existing.id) = (attempt.organization_id, attempt.id)
                RETURNING * INTO attempt;
            END IF;
        ELSE
            INSERT INTO vardaan.billing_attempts (
                organization_id, invoice_id, subscription_id, provider_account_id, provider_payment_id,
                merchant_payment_id, request_key, currency, amount_minor, status, verified_at
            ) VALUES (
                sub.organization_id, invoice, sub.id, sub.provider_account_id, provider_payment_id,
                merchant_payment_id, attempt_key, sub.currency, amount_minor, payment_status, statement_timestamp()
            ) RETURNING * INTO attempt;
        END IF;

        IF attempt.status = 'paid' AND payment_status = 'paid'
            AND (sub.status <> 'canceled' OR starts < coalesce(sub.period_end, sub.canceled_at, statement_timestamp()))
        THEN
            INSERT INTO vardaan.entitlements (
                organization_id, subscription_id, billing_attempt_id, plan_version_id,
                feature_code, source, starts_at, ends_at
            )
            SELECT sub.organization_id, sub.id, attempt.id, sub.plan_version_id, feature.feature_code,
                'paid', starts, ends
            FROM vardaan.plan_features AS feature WHERE feature.plan_version_id = sub.plan_version_id
            ON CONFLICT (organization_id, subscription_id, feature_code, starts_at) DO NOTHING;
            IF FOUND THEN
                PERFORM vardaan.billing_audit(sub.organization_id, NULL,
                    'billing.period_paid', 'billing_attempt', attempt.id);
            END IF;
            UPDATE vardaan.subscriptions AS candidate
            SET status = CASE WHEN candidate.status = 'canceled' THEN 'canceled'
                              WHEN ends <= statement_timestamp() THEN 'past_due' ELSE 'active' END,
                period_start = starts, period_end = ends
            WHERE (candidate.organization_id, candidate.id) = (sub.organization_id, sub.id)
              AND (candidate.period_end IS NULL OR candidate.period_end < ends);
        ELSIF attempt.status = 'failed' THEN
            SELECT CASE WHEN sub.status IN ('canceled', 'expired') THEN sub.status
                        WHEN sub.period_end > statement_timestamp() THEN sub.status ELSE 'past_due' END INTO next_status;
            UPDATE vardaan.subscriptions AS candidate SET status = next_status
            WHERE (candidate.organization_id, candidate.id) = (sub.organization_id, sub.id)
              AND candidate.status <> next_status;
        END IF;
    END IF;

    UPDATE vardaan.webhook_events AS event SET processed_at = statement_timestamp() WHERE event.id = claimed_event;
    RETURN true;
END;
$$;

CREATE FUNCTION vardaan.reserve_billing_refund(
    attempt uuid, refund_key uuid, amount_minor bigint, reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    owner_context record;
    payment vardaan.billing_attempts%ROWTYPE;
    refund vardaan.billing_refunds%ROWTYPE;
    refund_id uuid := gen_random_uuid();
    provider_subscription_id text;
    remaining numeric;
    trimmed_reason text := btrim(reason);
    requested_attempt ALIAS FOR $1;
BEGIN
    SELECT * INTO STRICT owner_context FROM vardaan.billing_owner();
    IF refund_key IS NULL OR amount_minor IS NULL OR amount_minor <= 0
       OR trimmed_reason IS NULL OR char_length(trimmed_reason) NOT BETWEEN 1 AND 240
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid refund request';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('billing-refund:' || owner_context.organization_id::text, 7408));

    SELECT * INTO payment FROM vardaan.billing_attempts AS paid
    WHERE (paid.organization_id, paid.id) = (owner_context.organization_id, requested_attempt)
      AND paid.status = 'paid' AND paid.merchant_payment_id IS NOT NULL FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'The sandbox payment is unavailable for refund';
    END IF;

    SELECT * INTO refund FROM vardaan.billing_refunds AS existing
    WHERE existing.organization_id = payment.organization_id AND existing.request_key = refund_key::text;
    IF FOUND THEN
        IF (refund.billing_attempt_id, refund.amount_minor, refund.reason)
            IS DISTINCT FROM (requested_attempt, reserve_billing_refund.amount_minor, trimmed_reason)
        THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Refund key already used for another request';
        END IF;
    ELSE
        SELECT payment.amount_minor - coalesce(sum(existing.amount_minor), 0) INTO remaining
        FROM vardaan.billing_refunds AS existing
        WHERE (existing.organization_id, existing.billing_attempt_id) = (payment.organization_id, payment.id)
          AND existing.status <> 'failed';
        IF amount_minor > remaining THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Refund exceeds the remaining payment amount';
        END IF;
        INSERT INTO vardaan.billing_refunds (
            organization_id, id, billing_attempt_id, provider_account_id, provider_refund_id,
            request_key, currency, amount_minor, reason, status
        ) VALUES (
            payment.organization_id, refund_id, payment.id, payment.provider_account_id,
            'vrd_' || replace(refund_id::text, '-', ''), refund_key::text, payment.currency,
            amount_minor, trimmed_reason, 'pending'
        ) RETURNING * INTO refund;
        PERFORM vardaan.billing_audit(payment.organization_id, owner_context.member_id,
            'billing.refund_reserved', 'billing_refund', refund.id);
    END IF;
    SELECT sub.provider_subscription_id INTO STRICT provider_subscription_id FROM vardaan.subscriptions AS sub
    WHERE (sub.organization_id, sub.id) = (payment.organization_id, payment.subscription_id);

    RETURN jsonb_build_object('id', refund.id, 'providerRefundId', refund.provider_refund_id,
        'subscriptionProviderId', provider_subscription_id, 'paymentProviderId', payment.merchant_payment_id,
        'amountMinor', refund.amount_minor::text, 'status', refund.status);
END;
$$;

CREATE FUNCTION vardaan.billing_refund_subscription(refund_id text, merchant_payment_id text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
    SELECT sub.provider_subscription_id
    FROM vardaan.billing_refunds AS existing
    JOIN vardaan.billing_attempts AS paid
        ON (paid.organization_id, paid.id) = (existing.organization_id, existing.billing_attempt_id)
    JOIN vardaan.subscriptions AS sub ON (sub.organization_id, sub.id) = (paid.organization_id, paid.subscription_id)
    WHERE existing.provider_account_id = vardaan.sandbox_billing_account()
      AND existing.provider_refund_id = refund_id
      AND paid.merchant_payment_id = billing_refund_subscription.merchant_payment_id;
$$;

CREATE FUNCTION vardaan.billing_apply_refund(
    event_key text, digest bytea, event_type text, subscription_provider_id text,
    refund_provider_id text, refund_status text, amount_minor bigint
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    payment vardaan.billing_attempts%ROWTYPE;
    refund vardaan.billing_refunds%ROWTYPE;
    target_payment uuid;
    tenant uuid;
    claimed_event uuid;
    refunded numeric;
BEGIN
    IF refund_provider_id IS NULL OR subscription_provider_id IS NULL OR amount_minor IS NULL
       OR amount_minor <= 0 OR refund_status IS NULL OR refund_status NOT IN ('pending', 'succeeded', 'failed')
    THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid verified refund data';
    END IF;
    claimed_event := vardaan.claim_billing_event(event_key, digest, event_type);
    IF claimed_event IS NULL THEN RETURN false; END IF;

    SELECT existing.organization_id, existing.billing_attempt_id INTO tenant, target_payment
    FROM vardaan.billing_refunds AS existing
    JOIN vardaan.billing_attempts AS paid
        ON (paid.organization_id, paid.id) = (existing.organization_id, existing.billing_attempt_id)
    JOIN vardaan.subscriptions AS sub ON (sub.organization_id, sub.id) = (paid.organization_id, paid.subscription_id)
    WHERE existing.provider_account_id = vardaan.sandbox_billing_account()
      AND existing.provider_refund_id = refund_provider_id
      AND sub.provider_subscription_id = subscription_provider_id
      AND existing.amount_minor = billing_apply_refund.amount_minor;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Verified refund does not match a reservation';
    END IF;
    SELECT * INTO STRICT payment FROM vardaan.billing_attempts AS paid
    WHERE (paid.organization_id, paid.id) = (tenant, target_payment) FOR UPDATE;
    SELECT * INTO STRICT refund FROM vardaan.billing_refunds AS existing
    WHERE existing.organization_id = tenant AND existing.provider_refund_id = refund_provider_id FOR UPDATE;

    IF refund.status <> 'succeeded' AND ((refund.status = 'pending' AND refund_status = 'failed') OR refund_status = 'succeeded') THEN
        UPDATE vardaan.billing_refunds AS existing SET status = refund_status
        WHERE (existing.organization_id, existing.id) = (refund.organization_id, refund.id);
        PERFORM vardaan.billing_audit(tenant, NULL, 'billing.refund_reconciled', 'billing_refund', refund.id);
        IF refund_status = 'succeeded' THEN
            SELECT coalesce(sum(existing.amount_minor), 0) INTO refunded FROM vardaan.billing_refunds AS existing
            WHERE (existing.organization_id, existing.billing_attempt_id) = (tenant, payment.id)
              AND existing.status = 'succeeded';
            IF refunded >= payment.amount_minor THEN
                UPDATE vardaan.entitlements AS access
                SET revoked_at = statement_timestamp()
                WHERE (access.organization_id, access.billing_attempt_id) = (tenant, payment.id)
                  AND access.revoked_at IS NULL AND access.ends_at > statement_timestamp();
            END IF;
        END IF;
    END IF;
    UPDATE vardaan.webhook_events AS event SET processed_at = statement_timestamp() WHERE event.id = claimed_event;
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION vardaan.sandbox_billing_account(), vardaan.billing_owner(),
    vardaan.billing_audit(uuid, uuid, text, text, uuid), vardaan.billing_overview(),
    vardaan.reserve_billing_checkout(uuid, uuid), vardaan.billing_cancel_context(),
    vardaan.billing_mark_cancelled(uuid), vardaan.claim_billing_event(text, bytea, text),
    vardaan.billing_apply_verified(text, bytea, text, text, text, text, text, bigint, timestamptz, text, bigint, integer),
    vardaan.reserve_billing_refund(uuid, uuid, bigint, text), vardaan.billing_refund_subscription(text, text),
    vardaan.billing_apply_refund(text, bytea, text, text, text, text, bigint) FROM PUBLIC;
ALTER FUNCTION vardaan.sandbox_billing_account() OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_owner() OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_audit(uuid, uuid, text, text, uuid) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_overview() OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.reserve_billing_checkout(uuid, uuid) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_cancel_context() OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_mark_cancelled(uuid) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.claim_billing_event(text, bytea, text) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_apply_verified(text, bytea, text, text, text, text, text, bigint, timestamptz, text, bigint, integer)
    OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.reserve_billing_refund(uuid, uuid, bigint, text) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_refund_subscription(text, text) OWNER TO vardaan_billing_commands;
ALTER FUNCTION vardaan.billing_apply_refund(text, bytea, text, text, text, text, bigint)
    OWNER TO vardaan_billing_commands;
REVOKE CREATE ON SCHEMA vardaan FROM vardaan_billing_commands;
GRANT EXECUTE ON FUNCTION vardaan.billing_overview(), vardaan.reserve_billing_checkout(uuid, uuid),
    vardaan.billing_cancel_context(), vardaan.billing_mark_cancelled(uuid),
    vardaan.reserve_billing_refund(uuid, uuid, bigint, text) TO vardaan_runtime;
GRANT EXECUTE ON FUNCTION
    vardaan.billing_apply_verified(text, bytea, text, text, text, text, text, bigint, timestamptz, text, bigint, integer),
    vardaan.billing_apply_refund(text, bytea, text, text, text, text, bigint),
    vardaan.billing_refund_subscription(text, text) TO vardaan_billing_worker;
