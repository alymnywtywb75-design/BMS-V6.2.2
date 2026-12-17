# BMS V6.2.2 Security Notes

## Distributed vault rate limiting

The vault Edge Function no longer treats isolate-local memory as an enforcement boundary. It calls `public.bms_consume_rate_limit` with the authenticated user's JWT. The RPC verifies `auth.uid() = p_user_id`, uses a single atomic upsert keyed by `(user_id, action)`, and returns whether the request is within its fixed window. Current limits are 10 `create` and 30 `unlock` operations per 60 seconds per user. RPC errors fail closed with HTTP 503; exceeded limits return HTTP 429.

Apply `supabase-bms-rate-limit.sql` before deploying the Edge Function. No access token is written to the rate-limit table. The table is inaccessible to anon/authenticated direct table operations; only the restricted RPC is granted to authenticated callers. Expired rows are opportunistically removed by the RPC. Add a scheduled cleanup job if the table's retention/volume warrants it.

Unauthenticated traffic is rejected before the RPC and therefore still requires Supabase gateway/platform-level abuse protection. Do not treat the authenticated RPC as a substitute for gateway limits, WAF controls, or monitoring.

## Customer references

`customerId` is the stable relationship key. Customer display names remain in historical invoice/order records. Legacy name-only records are associated only on a unique exact normalized-name match. Ambiguous, missing, or stale references remain unresolved and should be reviewed manually. Deleting a customer must not cascade-delete invoices or orders.

## Backup and restore

JSON backups are plaintext. Store them securely. Validation rejects malformed/unsupported backups before workspace changes. Safe merge keeps current records on conflicts. Replacement remains destructive and requires explicit confirmation plus a verified verified in-memory pre-restore snapshot (not durable across refresh/closure). Session storage is not durable backup storage and is not a substitute for a separately verified cloud recovery point.

## Remaining security verification

No live RLS tests, deployed policy inspection, production CSP check, secret scan of deployed bundles, independent penetration test, or production deployment verification was performed for this candidate. The managed vault design is not zero-knowledge: the key service can unwrap the user's data key for that authenticated user.
