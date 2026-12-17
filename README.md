# Business Management Suite Cloud — Version 6.2.2

A cloud-connected business workspace built with React, Vite and Supabase. It is intended for small businesses and independent service providers that need a lightweight customer, order, invoice and expense workspace.

## Features

- Dedicated password-recovery screen that handles Supabase recovery sessions and updates the password without touching workspace records.
- Strict local workspace validation before cloud sync; missing or malformed local records pause synchronization instead of silently uploading an empty workspace.

- Supabase email/password authentication and password-reset flow.
- A separate cloud workspace for each authenticated user, protected by PostgreSQL Row Level Security (RLS).
- User-scoped workspace access through Supabase RLS; the decrypted workspace remains in application memory and is encrypted before cloud synchronization. UI preferences are stored locally per account and device.
- Customer, order, service/product and expense management, including edit and delete workflows.
- Order quantity and unit-price entry with a live calculated total; legacy orders remain compatible as quantity 1.
- Invoice creation, editing, printing, due-date status and individual payment history.
- Payment ledger with payment date, method and reference/note; invoice balance is calculated from the ledger.
- Legacy V2/V3 invoice `paid` amounts are retained and migrated into a payment-history entry.
- CSV export with spreadsheet-formula injection mitigation.
- JSON backup and validated restore (supports V2–V5 workspace backups; 10 MB import limit).
- Dark/light theme, responsive layout, search, summary reports and business settings.
- Optimistic cloud concurrency checks. If another device changes the cloud workspace, stale updates are rejected rather than silently overwriting newer data.

## Requirements

- Node.js 18 or newer (Node.js 20 LTS recommended).
- A Supabase project.
- HTTPS hosting for production.

## Supabase setup

1. Export a backup of any existing workspace data before changing database policies.
2. Open Supabase Dashboard → SQL Editor.
3. Run the complete `supabase-schema.sql` script. It removes all existing policies on `public.business_workspace_data` and recreates owner-only policies. Review any custom policies on that table before running it.
4. In Supabase Authentication → Providers, enable Email.
5. In Authentication → URL Configuration, set the production Site URL and allowed Redirect URLs.
6. Copy `.env.example` to `.env.local` and set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (public anon/publishable key only).
7. Never put the Supabase service-role key in this browser application.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## Production build

```bash
npm run build
npm run preview
```

## Data isolation and synchronization

- Each authenticated user has one row in `public.business_workspace_data`.
- RLS policies require `auth.uid() = user_id` for select, insert and update. Client-side delete access is not granted.
- Cloud data is fetched for the authenticated user and decrypted in memory only after access authorization; plaintext workspace records are not intentionally persisted in localStorage.
- A newly registered account with no existing cloud row receives an empty encrypted workspace. Existing legacy cloud rows are blocked and preserved; they are never replaced with an empty workspace.
- Cloud updates require the last server-issued `updated_at` timestamp. A stale client cannot overwrite a newer cloud version.
- Simultaneous edits are not merged automatically. On a conflict, export a backup before refreshing and reconciling the records.

## Release validation checklist

The source package has been reviewed. A production build and live Supabase verification still need to be run in the target environment with dependencies installed and the actual project credentials configured. The current delivery environment could not complete dependency installation, so build status remains unverified.

Before accepting paying customers, test all of the following:

1. Run `npm ci`, `npm test`, and `npm run build` from a clean checkout.
2. Apply `supabase-schema.sql` to a staging Supabase project and inspect `pg_policies` for the workspace table.
3. Create two test accounts in separate browser profiles. Add distinct records to each and confirm neither account can read or overwrite the other's workspace.
4. Test signup, email confirmation, sign-in, password reset, sign-out and expired sessions.
5. Open one account on two devices. Change the same workspace from both and confirm stale writes are rejected with a visible conflict.
6. Test add/edit/delete for each record type, including order quantity and automatic totals.
7. Create invoices using default and custom tax, record multiple partial payments, remove a payment, and verify paid and outstanding totals.
8. Test invoice printing with HTML-like names, non-Latin text and long notes.
9. Export CSV and open it in a spreadsheet application. Restore V2, V3, V4 and V5 JSON backups in a test account.
10. Test mobile layouts, slow/offline connections, browser refresh and storage quota errors.
11. Configure HTTPS, privacy policy, terms, refund policy, support contact and a real backup/retention process.
12. Verify legal eligibility, taxes, payment-provider support and payout availability before selling subscriptions or collecting payments.

## Known limitations

- This release stores each user's workspace as one JSON document. It is suitable for a small initial product, but larger deployments should migrate to normalized tables with server-side validation, pagination and audit logs.
- There are no team roles, subscription billing, automated server-side backups, audit trail, support administration or automated end-to-end tests yet.
- RLS and client logic must be tested against the actual Supabase project; source review alone is not a security certification.
- A browser app cannot guarantee recovery after device loss, account deletion or a user deleting their own backups.

## BMS V6.2.2 security and owner console

See `README-V5-SECURITY.md` for the SQL deployment order, owner bootstrap, `/control` console, subscription enforcement, and mandatory pre-launch security tests. Run `supabase-v5-security.sql` only after backing up the project and reviewing the migration. Never expose a Supabase service-role key in frontend code.
