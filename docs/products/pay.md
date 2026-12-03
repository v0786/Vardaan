# Vardaan Pay

## Purpose
Payment management. Primary role: Billing owner.

## Planned features
- Subscription checkout
- payment status
- refunds
- merchant settlements later

## Data model
- billing_order (tenant scoped; field-level design pending)
- payment_attempt (tenant scoped; field-level design pending)
- refund (tenant scoped; field-level design pending)

## Workflow
Authorized user opens module, selects organization and permitted branch, views records, performs permitted action, receives confirmation or actionable error. Audit sensitive changes. Enforce permissions and subscription entitlements on server; do not rely on navigation visibility.

## Acceptance gates
- Cross-tenant reads and writes denied.
- Invalid input rejected; empty, loading and error states covered.
- Financial and sensitive changes audited; no secrets in client.
- Module-specific workflows require integration and end-to-end tests before launch.

## Status
Navigation shell only; no production functionality. See ../PAYMENTS.md for Cashfree and settlement gates.

