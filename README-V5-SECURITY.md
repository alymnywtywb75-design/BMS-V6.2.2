# BMS v5 — Security and Owner Console

## What is included
- `/control` owner console. Account listing and subscription changes are executed through database RPC functions that check the authenticated user's server-side admin allowlist.
- Seven-day trial records are created by a database trigger for new signups; existing auth users are backfilled when the migration runs.
- Subscription entitlement is checked through `bms_get_my_access()` before the customer workspace is shown.
- Customer subscription rows are read-only to their owner. Browser clients cannot write subscription state or grant themselves admin status.
- Account/workspace isolation continues to rely on the existing `business_workspace_data` RLS policies from `supabase-schema.sql`.

## Deployment order
1. Back up the Supabase database.
2. In Supabase SQL Editor, run `supabase-schema.sql` (if not already applied and verified).
3. Run `supabase-v5-security.sql` in full.
4. Create your own account on the BMS website and confirm its email.
5. Replace the placeholder email in `OWNER-SETUP.sql`, then run it in SQL Editor. Do not grant admin to customer accounts.
6. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the hosting provider. Never put a `service_role` key in frontend environment variables.
7. Deploy the Vite build. Open `/control` while signed in with the owner account.

## Important security boundaries
- `/control` is not protected by secrecy of its URL. Authorization is enforced by database functions and the private `bms_admins` allowlist.
- Never expose Supabase service-role credentials in the browser, Git repository, ZIP, or public build.
- Keep RLS enabled and test with two unrelated customer accounts before accepting payments.
- The admin console currently supports account listing and setting plan/status. It does not process payments or independently prove a bank transfer. Verify payments before manually activating a subscription.
- The current active-period action in the console sets a 30-day period from the time Save is clicked. Extend this workflow before offering annual or custom billing.
- This release does not claim that any system is impossible to bypass. Security requires correct deployment, tested RLS policies, secure account credentials, and ongoing patching.

## Required pre-launch tests
- Owner can open `/control`; a normal customer receives Access denied.
- Customer A cannot read or change Customer B's workspace.
- Customer A cannot insert/update subscription rows or add themselves to `bms_admins`.
- Expired trial and suspended subscription block workspace access.
- Active subscription allows workspace access until its period end.
- Verify auth email confirmation and password recovery redirects on the production domain.
