# Cashfree sandbox subscriptions

Phase 08 implements the SaaS billing path behind a server-side sandbox switch. The separate merchant payment workflow remains a later phase. The sandbox adapter targets Cashfree's `https://sandbox.cashfree.com/pg` API with version `2026-01-01`. The browser SDK runs in sandbox mode. The phase does not enable gateway operations in development unless an operator opts in.

## Configure the sandbox

1. Migrate a disposable development database through the billing migration. With the migration administrator, insert a test INR plan and version, its test feature codes, and that version ID in `vardaan.sandbox_billing_offers`. Production prices remain undecided. The repository ships no purchasable offer by default.
2. Configure an authorized HTTPS app origin, its Supabase Auth return allowlist, and a same-origin Node routing layer. Add the sandbox webhook at `/api/v1/webhooks/cashfree` in the Cashfree sandbox dashboard. Use a test workspace and provider test identities under your control.
3. Add `CASHFREE_SANDBOX_APP_ID`, `CASHFREE_SANDBOX_SECRET_KEY`, and `BILLING_DATABASE_URL` as server secrets. The billing URL uses a separate login that can assume only `vardaan_billing_worker` for provider reconciliation. The application database login can assume `vardaan_runtime`. Do not grant either group role to Supabase browser API roles. Set `CASHFREE_SANDBOX_ENABLED=true` only after configuring both actor and worker paths.
4. Exercise hosted checkout, mandate authorization, first successful recurring charge, failed renewal, duplicate and delayed signed webhook, cancellation while access is paid through, and partial and full refunds. Check the resulting invoice, attempt and entitlement rows and audit stream. Remove sandbox enablement if verification fails.

## State and trust boundaries

- The owner selects an explicitly listed plan. The server reserves an idempotent local subscription before provider checkout and supplies the versioned price and interval to Cashfree. Browser return parameters select the owner's billing view and never mark a charge paid.
- The webhook verifies HMAC-SHA256 over the header timestamp and exact request bytes before parsing. Only provider IDs and event type survive parsing. The server fetches the canonical subscription, charge or refund over the authenticated sandbox API. The worker transaction deduplicates the accepted payload digest and checks plan, namespace, amount and status before recording the outcome. Handler failures return an error so delivery can be retried.
- A mandate is separate from a paid recurring charge. Verified successful `CHARGE` records create subscription periods and feature grants. Failed attempts do not grant access. Prior verified paid periods expire by date. Late and duplicate events cannot downgrade a recorded paid attempt or create a second grant for the same period.
- Cancellation retains an existing paid-through grant. Refund reservation locks the original charge and includes pending refunds in the remaining refundable balance. A verified cumulative full refund revokes grants backed by that charge. An unconfirmed or partial refund does not revoke the paid period.
- Manual POS tender and merchant settlements remain separate from SaaS billing. The sandbox integration does not move live funds.

## Verification scope

Local tests use synthetic Cashfree API responses and signed event fixtures. Native PostgreSQL exercises the actual billing state transitions and rollback, and Chromium fixtures exercise the owner portal. The real provider sandbox remains gated on authorized sandbox credentials, an HTTPS webhook endpoint and test offers. No hosted billing hookup or provider transaction was performed for this phase.

Official reference pages reviewed for implementation. [Subscription API](https://www.cashfree.com/docs/api-reference/payments/latest/subscription/overview) · [Hosted checkout](https://www.cashfree.com/docs/payments/subscription/hosted-checkout) · [Subscription events](https://www.cashfree.com/docs/payments/subscription/webhooks) · [Webhook signature](https://www.cashfree.com/docs/payments/online/webhooks/signature-verification)
