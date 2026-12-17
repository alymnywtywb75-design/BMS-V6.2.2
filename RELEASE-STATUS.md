# BMS V6.2.2 — Production Candidate Status

**Release status: NOT production-ready.** This is a source-level candidate with targeted fixes and expanded unit tests. No deployment or live Supabase verification is claimed.

## 1. IMPLEMENTED AND TESTED

- Stable customer relationship logic in `customerIntel.js`: explicit customer IDs take precedence; name-only legacy records resolve only when exactly one customer matches; ambiguous/orphan records remain unresolved rather than being attached to the wrong customer.
- New/edited invoices and orders store `customerId` and retain the original customer name field for document history.
- Safe one-time legacy relationship backfill is wired for unique matches; customer rename preserves the link and historical customer text.
- Customer deletion remains non-cascading for invoices/orders.
- Backup validation includes application identity, supported versions, required table arrays, unique/non-empty record IDs, bounded nesting/field counts, date checks, payment structure and amount validation.
- Restore plan reports added, matching, conflicting, and replacement-absent records. Safe merge keeps current records on ID conflicts.
- Restore snapshot is verified before applying either merge or replacement; verified in-memory recovery enables undo until the page is closed or refreshed.
- Distributed rate-limit implementation is provided through `supabase-bms-rate-limit.sql`; the Edge Function uses authenticated atomic RPC counters per user/action and fails closed when the limiter is unavailable.
- Data-quality detection identifies unresolved, ambiguous and orphaned customer references.
- New regression tests cover customer identity and backup/restore planning.

## 2. IMPLEMENTED BUT NOT VERIFIED IN PRODUCTION

- Supabase rate-limit SQL/RPC and Edge Function integration. The migration has not been applied to a live project, and concurrency/multi-instance behavior has not been exercised against Supabase.
- Customer-ID migration/backfill behavior in the browser. Unit-level logic is tested, but full UI flows and persisted cloud workspace behavior have not been browser-tested.
- In-memory restore recovery is verified before applying changes, but does not survive page refresh/closure. Durable encrypted/server-side recovery remains unimplemented.

## 3. NOT IMPLEMENTED / BLOCKED

- Durable cross-device restore recovery, transactional cloud restore with server-side rollback/read-back verification, and crash-safe atomic replacement.
- Complete manual customer-link association UI. The current normal invoice/order editor can associate records; a dedicated unresolved-relationship review workflow is still required.
- Full conflict-resolution UI and tested multi-device/offline conflict workflows.
- Certified plaintext/recovery-key legacy workspace migration workflow. Existing records must remain untouched; do not migrate automatically.
- Actual two-account Supabase RLS/encryption-envelope isolation tests and verification of deployed SQL policies/functions.
- Production CSP/security-header audit against a deployed origin and independent security review.
- Complete Arabic translation/RTL audit and per-account cloud language synchronization.
- Activity timeline, smart reminders, dashboard customization, and the remaining advanced insight/product modules.
- `npm ci`, production build, dependency audit, browser/device QA, accessibility/performance QA, deployment verification and rollback drill.

## Verification record

| Check | Result |
|---|---|
| `npm test` | **42 passed, 0 failed** (`node --test`, 2026-11-23, sandbox Node v22.23.5; 39 original + 3 Phase 1) |
| `npm ci --no-audit --no-fund` | **Timed out at 120 seconds**; no clean dependency install established |
| `npm run build` | **Failed to start:** `vite: not found` after dependency install timeout |
| `npm audit --audit-level=low` | **Blocked:** registry request failed with `EAI_AGAIN`; no vulnerability result obtained |
| Deno Edge Function check/deploy | Not run; Deno/Supabase credentials unavailable |
| Live Supabase RLS/rate-limit tests | Not run |
| Browser/mobile/tablet QA | Not run |

## Required before production

1. Apply `supabase-bms-rate-limit.sql` to the target Supabase project.
2. Deploy `supabase/functions/smart-handler/index.ts` only after confirming the RPC exists and authenticated execution grants are correct.
3. Run concurrent rate-limit tests using real separate authenticated sessions and multiple function instances.
4. Execute two-account RLS, workspace, settings, subscription, admin, and envelope-isolation tests.
5. Complete transactional backup/restore and conflict-resolution workflows, plus a tested recovery/rollback drill.
6. Complete migration UI and all Arabic/RTL requirements.
7. Obtain a clean `npm ci`, passing `npm test`, passing `npm run build`, reviewed `npm audit`, and actual browser/device QA.
8. Complete deployment, secret, CSP, cache-control, and rollback verification.

**Do not onboard live businesses or migrate customer workspaces on this candidate.**
