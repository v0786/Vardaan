# Vardaan POS

## Purpose
Sales and billing. Primary role: Cashier.

## Planned features
- Catalogue
- cart
- invoice
- payment recording
- returns

## Data model
- sale (tenant scoped; field-level design pending)
- sale_item (tenant scoped; field-level design pending)
- invoice (tenant scoped; field-level design pending)

## Workflow
Authorized user opens module, selects organization and permitted branch, views records, performs permitted action, receives confirmation or actionable error. Audit sensitive changes. Enforce permissions and subscription entitlements on server; do not rely on navigation visibility.

## Acceptance gates
- Cross-tenant reads and writes denied.
- Invalid input rejected; empty, loading and error states covered.
- Financial and sensitive changes audited; no secrets in client.
- Module-specific workflows require integration and end-to-end tests before launch.

## Status
Operational POS code is available for staging setup and workflow testing. Retail, restaurant, and wholesale workflows share branch stock, tenders, printable sales documents, and till sessions. Inventory in the POS includes purchase orders, goods receipts, and returns to vendors. See the root README for setup.
