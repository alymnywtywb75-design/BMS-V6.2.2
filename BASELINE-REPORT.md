# BMS V6.2.2 — Phase 0 Baseline Report
Date: 2026-11-23 · Environment: sandbox, Node v22.23.5, npm 10.9.9, no network egress

## Existing modules
src/App.jsx, CloudGate.jsx, AdminPanel.jsx, i18n.js, components/{Dashboard,CommandPalette,Charts}.jsx,
lib/{analytics,backup,crypto,customerIntel,dataQuality,insightsExtra,managedVault,supabase}.js,
supabase/functions/smart-handler/index.ts, 7 root SQL files (+2 archived), public/{_headers,sw.js,manifest}.

## Existing tests
`npm test` baseline: 39 passed, 0 failed (analytics 14, crypto 10, v621-features 15).

## Already implemented (per source inspection)
- customerId-keyed intelligence; unique-name-only legacy matching; non-cascading customer delete.
- validateBackup / restorePlan / mergeMissing (pure); in-memory verified restore snapshot + undo.
- smart-handler: AES-256-GCM key wrapping with AAD (user+key version); per-user/per-action RPC rate limit, fail closed (503), 429 on limit.
- Data-quality detection (read-only); extra insights.

## Known defects / gaps (confirmed by reading source)
1. FIXED: unresolved temp identity was `unresolved:<id>` — invoice and order with same ID merged. Now `unresolved:<type>:<id>`.
2. Restore undo is in-memory only (useRef); lost on refresh. No persistent journal, no staged commit, no read-back.
3. Rate limiter: fixed window; rows deleted opportunistically; no Retry-After header on 429; no security-event logging table; no SQL/Edge tests exist.
4. No conflict-resolution UI, no migration workflow/status UI, no manual customer-link review UI, no migration rollback.
5. i18n.js has no audited Arabic/RTL coverage for backup/restore, migration, conflicts.
6. P2 modules (timeline, reminders, dashboard customization, data-quality review UI) absent.

## External dependencies / DB requirements
@supabase/supabase-js, react, react-dom, lucide-react, vite, @vitejs/plugin-react. Edge Function imports supabase-js via esm.sh.
Requires supabase-schema.sql, v5-security(-v2), v6-admin-audit, v6-subscription-history, bms-rate-limit SQL, env: BMS_ALLOWED_ORIGINS, BMS_KMS_KEYS_JSON, BMS_KMS_ACTIVE_KEY_VERSION.

## Verification limits in this environment
npm ci / build / audit, Deno, live Supabase (RLS, rate limit) and browsers are unavailable (no network). Not verified.
