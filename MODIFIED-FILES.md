# BMS V6.2.2 modified files

- `src/lib/customerIntel.js` — stable customer ID aggregation and safe legacy matching.
- `src/App.jsx` — customerId persistence in invoices/orders, safe unique legacy backfill, customer lookup by ID, and session-scoped verified restore recovery.
- `src/lib/backup.js` — stricter backup validation and richer restore conflict planning.
- `src/lib/dataQuality.js` — unresolved, ambiguous, and orphan customer reference detection.
- `supabase/functions/smart-handler/index.ts` — atomic distributed rate-limit RPC enforcement; fail-closed behavior.
- `supabase-bms-rate-limit.sql` — new database migration for atomic rate limiting.
- `tests/v621-features.test.js` — added customer identity and backup/restore regression coverage.
- `package.json`, `package-lock.json`, `VERSION` — synchronized to 6.2.2 without dependency upgrades.
- `CHANGELOG.md`, `RELEASE-STATUS.md`, `SECURITY-V6.2.2.md`, `PRODUCTION-DEPLOYMENT-CHECKLIST.md`, `README.md`, `SECURITY-AUTOMATIC-VAULT.md` — release and security documentation.
- `src/lib/customerIntel.js` — temporary unresolved identity now includes record type.
- `tests/phase1-identity.test.js`, `BASELINE-REPORT.md` — new.
