# Changelog

## 6.2.2 — 2026-11-23

### Fixed
- Customer intelligence now aggregates by immutable `customerId`; legacy name-only invoice/order references are linked only when exactly one customer matches.
- New and edited invoices/orders persist `customerId` while retaining the original customer display text for historical documents.
- Customer deletion does not cascade into invoice/order records; dangling references remain visible to data-quality review.
- Backup validation now checks required app identity, supported version, record IDs and uniqueness, nested depth/field bounds, date values, invoice totals, payment arrays and positive payment amounts.
- Restore previews now distinguish matching IDs, conflicting records, additions and records absent from a replacement backup.
- Restore recovery snapshots are independently verified in memory before applying changes; undo is available only until the page is closed or refreshed.
- BMS vault throttling now calls an atomic, per-user/per-action Supabase RPC rather than relying on isolate-local JavaScript memory. Rate-limit RPC failures fail closed with HTTP 503.
- Data-quality detection now reports unresolved, ambiguous and orphaned customer references.

### Fixed (interim, Phase 1)
- Unresolved customer temporary identities now include the record type (`unresolved:<type>:<id>`); an invoice and an order with the same ID no longer merge.

### Added
- `tests/phase1-identity.test.js` (3 tests) and `BASELINE-REPORT.md`.
- `supabase-bms-rate-limit.sql` migration for the durable shared rate-limit table and authenticated atomic RPC.
- Regression tests for duplicate customer names, stable IDs, unique/ambiguous legacy matching, deleted customer references, malformed backups, and restore conflict planning.

### Verification limitations
- `npm test`: **39 passed, 0 failed** in the final run.
- `npm ci`: timed out; production dependencies were not installed cleanly.
- `npm run build` could not start because Vite was unavailable; `npm audit` was blocked by registry DNS failure; Deno typecheck/deployment, live Supabase/RLS tests, and browser/device QA were not completed.
- The SQL migration must be applied before deploying the updated Edge Function; otherwise vault requests fail closed.
