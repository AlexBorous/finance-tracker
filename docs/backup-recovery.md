# Backup and recovery

Production snapshots run once per Athens day on the hourly Worker schedule, independently of bank/myDATA sync success. An owner can run the same operation from `/recovery`. The previous verified snapshot remains selected until a new snapshot passes all checks.

The private `FINANCE_FILES` R2 bucket holds:

- `receipts/<uuid>`: immutable uploaded originals, never served publicly.
- `backups/<timestamp>-<uuid>/database.json`: versioned table/column/row snapshot, including cloud workspace configuration and receipt metadata. One-use sign-in authorizations are excluded.
- `backups/<timestamp>-<uuid>/documents/<receipt-id>`: independent receipt copies. The snapshot references these copies rather than the live originals.
- `releases/finance.apk`: the owner-protected Android preview download.

Each backup verifies the original document checksum, writes and rereads the document copy, writes and rereads the database snapshot and checks its SHA-256, then imports the saved snapshot into a newly named recovery Durable Object. Every restored table is checked for row counts and full row contents, and SQLite foreign keys are checked. The scratch object is emptied afterwards. Live books are never replaced by a drill. Failed attempts may leave unselected R2 objects; no automatic deletion or retention rule is applied in this first version.

## Download and independent offline drill

1. Sign in to `/recovery` and download the latest verified database snapshot. Keep it private: it contains financial records and hashed phone credentials.
2. Run `pnpm tsx scripts/restore-backup.ts /private/path/database.json /private/path/new-recovery.db`. The destination must not exist. The command restores into a new SQLite database, checks integrity, and revokes all restored phone access. It never uses `FINANCE_DB` or the default database.
3. Receipt originals remain independently copied in the private R2 backup prefix. Download those objects with authenticated Cloudflare tooling when making an off-account copy. Verify each against `receipts.sha256`. A database JSON download alone is not a portable archive of document bytes.
4. Cloud integration secrets, Access policy configuration and Android signing keys are not inside database snapshots; keep their recovery sources separately. Cloudflare secrets are required when rebuilding the service.

## Production replacement

Do not import an old snapshot over the running workspace or use the recovery drill as a live restore endpoint. First pause scheduled work, retain a fresh snapshot, select the intended snapshot and verify it using the drill. Restore into a replacement workspace with the same schema, copied documents and configuration, revoke all mobile devices and authorization codes, verify balances/transactions/invoices and owner authentication, then cut over the binding. Preserve the old workspace for rollback. This is an operator task requiring a deliberate recovery request, not an action exposed to the Android API.

R2 buckets have no public domain or CORS policy. All receipts and backups require owner browser authentication or an explicitly permitted mobile bearer endpoint; mobile devices cannot download database snapshots or APKs via their bearer token.
