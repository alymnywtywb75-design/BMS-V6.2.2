# BMS V6 — Encrypted Business Management Suite

> **Note (V6.1+):** new accounts use the automatic managed vault (see `SECURITY-AUTOMATIC-VAULT.md` and `RELEASE-STATUS.md`). The recovery-key flow below describes the legacy V6.0 format, which is preserved but no longer created. Legacy rows are never overwritten automatically.


## Current implementation

- Workspace data is encrypted in the browser with AES-256-GCM before it is written to Supabase.
- Each account receives an independent random 256-bit data-encryption key (DEK).
- The DEK is wrapped by a recovery key using PBKDF2-SHA256 with 600,000 iterations.
- The recovery key and unwrapped DEK are never written to Supabase or localStorage.
- The unwrapped DEK is held in memory only while the workspace is unlocked and is cleared on sign-out or account change.
- Supabase stores an encrypted record containing a key envelope and encrypted workspace payload.
- Workspace updates use `updated_at` optimistic concurrency checks. A conflict pauses automatic sync rather than overwriting another session.
- Existing plaintext and legacy encrypted rows are blocked and preserved. They are not replaced by an empty workspace, even with an `updated_at` compare-and-swap check.
- Per-user legacy localStorage workspace keys are retained pending a verified migration. The theme and language preferences are stored locally per account and device.

## First login / migration

1. Sign in with an account that has workspace access.
2. If no workspace row exists, BMS can initialize a new managed encrypted workspace.
3. If a managed-vault row exists, BMS authenticates the user, unwraps that account's DEK through the authenticated Edge Function, decrypts in the browser, and verifies the row has not changed during unlock.
4. If a legacy recovery-key vault, plaintext workspace, malformed record, or unsupported format exists, BMS blocks setup and preserves the cloud row unchanged.
5. Do not manually replace a legacy row with an empty workspace. A migration must first create and verify a backup, obtain explicit customer consent, decrypt client-side where required, re-encrypt, read back and verify, and retain a rollback copy.

No automated legacy migration is currently implemented. Existing legacy data must remain untouched until that workflow is available and tested.

## Recovery-key warning

For legacy V6.0 recovery-key vaults, the recovery key is required to unlock that legacy data on a new device. New V6.1+ managed vaults use the authenticated managed key service and do not show a recovery key. BMS cannot recover a lost legacy recovery key. Do not send recovery keys to support or store them in the project repository.

## Exports and backups

- CSV exports and JSON backups are plaintext files and now require an explicit confirmation.
- Protect exported files as sensitive business records.
- A restored JSON backup is loaded into the unlocked app and then synchronized to Supabase in encrypted form.

## Local setup

1. Create `.env.local` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Use only the public anon/publishable key in the browser. Never put a service-role key in the client.
2. Run `npm ci`.
3. Run `npm test` to execute the cryptographic unit tests.
4. Run `npm run dev`.
5. Run `npm run build` before deployment.
6. Configure Supabase Auth redirect URLs and verify the workspace table, `updated_at` trigger, RLS policies, and subscription RPC in the target project.

## Database compatibility

The encrypted record remains a JSON object in the existing `business_workspace_data.workspace` column. No schema change is required for the encrypted record format. Existing server-side subscription checks, owner authorization, audit RPCs, and RLS policies are retained.

## Release limitations

The automated tests cover cryptographic primitives, analytics calculations, and data-envelope validation. They do not replace browser/device testing, two-account RLS testing, subscription/owner-console testing, Supabase integration testing, backup/restore testing, or a security review. Do not describe this build as production-certified until those checks have passed.
