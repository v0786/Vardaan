# Cashfree integration plan

## A. SaaS billing
Vardaan is merchant for its own fees. Backend validates plan version, creates subscription or one-time order, returns hosted checkout session. User authorizes mandate where required. Redirect is not proof of payment. Verify provider status and signed webhook; grant entitlements only on verified paid period (or explicitly configured trial). Record authorization separately from payment. Support cancellation, renewal, retries, refunds and receipts. Pre-debit notices and mandate rules must follow applicable provider terms.

## B. Merchant sales (phase 2)
Separate merchant order and ledger from SaaS revenue. Prefer approved direct merchant settlement arrangement; evaluate Cashfree Easy Split if approved for platform/vendor model. Onboard vendor with required KYC and bank verification, track approval, freeze vendor mapping at order creation. No live merchant checkout until approved. No platform custody or manual pooling of customer funds. No commission assumed; fees and liability require agreement. Track payment, refund, dispute and settlement separately; reconcile against provider reports daily.

## Controls
Server-only credentials, separate sandbox/production, HTTPS, hosted checkout (no raw card data). Verify raw-body signature and timestamp with official SDK; reject invalid events, persist dedupe key, validate order/account/amount/currency, apply atomic state transitions and acknowledge durable processing. Handle duplicates, delayed/out-of-order events, timeout and late success. Re-fetch provider status when uncertain. Refunds require authorized role, reason, remaining refundable amount and idempotency. Never retry ambiguous charges blindly. Log redacted IDs, alert on reconciliation differences.

## References
https://www.cashfree.com/devstudio/preview/subs/web/checkout
https://www.cashfree.com/devstudio/preview/pg/tools/webhookVerification
https://www.cashfree.com/docs/api-reference/payments/latest/split/easy-split-overview
https://www.cashfree.com/tnc/

Confirm API versions, methods, fees, KYC, international currencies and product activation before implementation. Sandbox first; no live credentials or activation in this plan.
