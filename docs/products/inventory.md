# Vardaan Inventory

## Purpose
Stock management. Primary role: Stock manager.

## Planned features
- Products
- suppliers
- stock movements
- purchase orders

## Data model
- product (tenant scoped; field-level design pending)
- stock_movement (tenant scoped; field-level design pending)
- purchase_order (tenant scoped; field-level design pending)

## Workflow
Authorized user opens module, selects organization and permitted branch, views records, performs permitted action, receives confirmation or actionable error. Audit sensitive changes. Enforce permissions and subscription entitlements on server; do not rely on navigation visibility.

## Acceptance gates
- Cross-tenant reads and writes denied.
- Invalid input rejected; empty, loading and error states covered.
- Financial and sensitive changes audited; no secrets in client.
- Module-specific workflows require integration and end-to-end tests before launch.

## Status
Navigation shell only; no production functionality. 

