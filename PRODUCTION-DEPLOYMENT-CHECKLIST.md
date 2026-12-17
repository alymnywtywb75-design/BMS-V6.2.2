# BMS V6.2.2 — Production deployment checklist

This checklist is intentionally not marked complete. The candidate ZIP contains no production credentials and has not been deployed.

## 1. Clean build

```sh
npm ci
npm test
npm run build
```

Do not deploy if any command fails. Retain the complete logs with the release record.

## 2. Frontend environment

Set only the public Supabase project URL and anon/publishable key at build time:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Never define `SUPABASE_SERVICE_ROLE_KEY`, `BMS_KMS_KEYS_JSON`, or any private master key as a `VITE_` variable.

## 3. Edge Function

Deploy:

```sh
supabase functions deploy smart-handler
```

Configure secrets in the Supabase project:

```sh
supabase secrets set BMS_KMS_KEYS_JSON='{"1":"<BASE64_32_BYTE_KEY>"}'
supabase secrets set BMS_KMS_ACTIVE_KEY_VERSION='1'
supabase secrets set BMS_ALLOWED_ORIGINS='https://<EXACT_PRODUCTION_HOST>'
```

Generate a unique 32-byte master key in an approved secret-management environment. Do not put it in Git, chat, frontend variables, or the ZIP. Keep previous key versions during rotation. The current in-function throttle is best-effort only; configure durable gateway/shared rate limiting.

## 4. Database and authorization

- Back up the Supabase database before any SQL changes.
- Review `supabase-schema.sql`, `supabase-v5-security.sql`, and the related security SQL scripts against the actual project's existing schema and policies before applying them.
- Confirm `business_workspace_data` has RLS enabled and forced, and authenticated users can select/insert/update only their own `user_id` row.
- Confirm client-side DELETE is not granted.
- Verify `bms_get_my_access` and admin RPCs are `SECURITY DEFINER` only where required, use a fixed `search_path`, and enforce server-side identity/role checks.
- Do not infer successful authorization from hidden UI controls.

## 5. Required integration tests

Use two disposable accounts and separate browser profiles:

- Attempt cross-account SELECT, UPDATE, and DELETE.
- Attempt to unwrap an envelope with the other account's session.
- Test expired/revoked sessions and inactive subscriptions.
- Test new workspace initialization in two simultaneous tabs.
- Test account switching, sign-out, refresh, and second-device unlock.
- Test offline edits, retry, stale `updated_at` conflicts, and preservation of both cloud and local recoverable data.
- Verify legacy plaintext and recovery-key rows remain unchanged when the app starts.

## 6. Browser and device QA

- Verify CSP and security headers on the deployed origin.
- Test Android Chrome, desktop Chromium/Firefox/Safari where supported, and tablet widths.
- Test Arabic/English switching, RTL forms/tables/print views, keyboard navigation, contrast, and screen-reader labels.
- Check console/network logs for leaked workspace plaintext, credentials, tokens, or key material.

## 7. Customer data and operations

- Do not migrate legacy workspaces until an explicit, backed-up, user-consented migration with read-back verification and rollback has been implemented and tested.
- Test encrypted backup export and non-destructive restore conflict behavior before offering it to customers.
- Establish documented backup retention, recovery, incident response, privacy, terms, refund, and support processes.
- Keep a signed release record with commit hash, build logs, test logs, database migration identifiers, deployed Edge Function version, and rollback instructions.

## V6.2.2 additional gates

- [ ] Apply `supabase-bms-rate-limit.sql` and verify function ownership, `search_path`, grants, RLS, and `auth.uid()` behavior.
- [ ] Deploy the updated `smart-handler` Edge Function only after the RPC exists; verify 429 under load and fail-closed 503 when the RPC is unavailable.
- [ ] Test rate-limit atomicity with concurrent requests and multiple Edge Function instances.
- [ ] Test duplicate customer names, rename, deletion, legacy unique match, ambiguous match, and historical invoice retention using a disposable workspace.
- [ ] Test backup validation, conflict preview, safe merge, replacement snapshot, refresh recovery and rollback using disposable data.
- [ ] Complete two-account RLS tests and browser/device QA; do not infer success from SQL inspection.
- [ ] Complete clean `npm ci`, `npm test`, `npm run build`, `npm audit`, and record exact output.
- [ ] Complete conflict recovery UI, migration workflow, Arabic/RTL, accessibility and responsive QA.
