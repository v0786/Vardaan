# Vardaan App — Loophole Audit & Fixes (`change.md`)

Date: 2026-12-07

## Summary
Audited the Vardaan OS & CRM web application across Security, Data Integrity, UX/Accessibility, and Core Domain logic, fixed all identified loopholes, and verified with `npm test` (11/11 passing) and `npm run build`.

---

## 1. Security Loopholes Fixed

### 1.1 Unsafe URL Schemes in Company Website Links
- **Loophole**: `company.website` was rendered directly into `<a href={company.website}>` and accepted unvalidated strings via `EntityModal` and CSV import, allowing `javascript:` or `data:` URIs.
- **Fix**: Added `sanitizeHttpUrl()` in `src/crm/crmData.mjs` (only permits `http:` and `https:` protocols, auto-normalizes bare domains to `https://`, and rejects unsafe schemes). Applied in `EntityModal.jsx` (with inline validation error), `CrmApp.jsx`, `storage.mjs`, and `importEntitiesFromCsv`.

### 1.2 CSV Formula / Spreadsheet Injection
- **Loophole**: `escapeCsvCell()` in `src/crm/crmData.mjs` escaped commas and quotes but did not neutralize leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) when exported CSVs are opened in Excel or Google Sheets.
- **Fix**: Updated `escapeCsvCell()` to prefix formula-triggering cells with `'` before quoting, and updated `importEntitiesFromCsv()` to strip the neutralization prefix on re-import for clean round-trips.

### 1.3 Prototype Pollution / Malformed `localStorage` State
- **Loophole**: `loadCrmState()` in `src/crm/storage.mjs` trusted `parsed.activities` and `parsed.tasks` objects directly from `localStorage` without filtering `__proto__`, `constructor`, or `prototype` keys or validating array entries.
- **Fix**: Added `sanitizeRecordMap()` and array/object filtering in `src/crm/storage.mjs`, plus URL sanitization on loaded company records.

### 1.4 Null/Type-Safety in Core Domain Guards
- **Loophole**: `canAccess()` and `paymentAccess()` in `src/domain.mjs` threw `TypeError` on `null`/non-object inputs or non-array `permissions`, and `totalMinor()` did not validate array/item types.
- **Fix**: Added explicit type and `Number.isSafeInteger` guards in `src/domain.mjs` so invalid inputs safely return `false` (or throw `'Invalid items'`/`'Invalid item'` in `totalMinor`).

---

## 2. Data Integrity & Edge-Case Loopholes Fixed

### 2.1 Company Rename Orphaning Contacts & Deals
- **Loophole**: Editing a company's `name` in `CrmApp.jsx` left linked `contacts` and `deals` pointing to the old company name.
- **Fix**: Updated `handleSaveEntity()` in `src/crm/CrmApp.jsx` to cascade-rename `company` across all matching `contacts` and `deals` when a company is renamed.

### 2.2 Non-HTTPS `crypto.randomUUID()` Failure
- **Loophole**: `crypto.randomUUID()` throws in non-secure contexts (e.g., plain HTTP over LAN on mobile).
- **Fix**: Added `generateId()` in `src/crm/crmData.mjs` using `crypto.randomUUID()` with a `crypto.getRandomValues()` + timestamp fallback, and replaced direct `crypto.randomUUID()` calls in `CrmApp.jsx` and `main.jsx`.

### 2.3 CSV Import Row Limit & Numeric Clamping
- **Loophole**: `importEntitiesFromCsv()` had no row-count cap for huge files, and deal `value`/`probability` could accept `NaN` or out-of-range values.
- **Fix**: Added a 5,000-row cap in `importEntitiesFromCsv()` and finite/range clamping (`value >= 0`, `0 <= probability <= 100`) in both `importEntitiesFromCsv()` and `CrmApp.jsx`.

---

## 3. UX & Accessibility Loopholes Fixed

### 3.1 Missing `Escape` Key Handling on Drawer & Modal
- **Loophole**: `ContactDrawer` and `EntityModal` could not be dismissed with the `Escape` key.
- **Fix**: Added `Escape` key listeners in `src/crm/ContactDrawer.jsx` and `src/crm/EntityModal.jsx`.

### 3.2 Stale Form State in `EntityModal`
- **Loophole**: `EntityModal` initialized `useState` only on mount, risking stale form values if `modal` changed without unmounting.
- **Fix**: Added a deterministic `key` prop on `<EntityModal />` in `src/crm/CrmApp.jsx`.

### 3.3 Accidental Destructive Deletes Without Undo
- **Loophole**: Deleting a Contact, Company, Deal, or clicking `Reset demo` immediately discarded data with no recovery path.
- **Fix**: Added in-app **Undo** support via `undoSnapshot` in the status banner in `src/crm/CrmApp.jsx` (avoiding `window.confirm()` so embedded webviews work cleanly).

---

## Verification
- `npm test` (`node --test tests/*.test.mjs`): **11/11 tests passed** (including new tests in `tests/crm.test.mjs` and `tests/domain.test.mjs`).
- `npm run build` (`vite build`): **Succeeded** (31 modules transformed).
