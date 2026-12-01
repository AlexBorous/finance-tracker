# Private Cloudflare deployment

Production: the `origin` in `config/deployment.json`.

The deployed application, SQLite storage and scheduled work run entirely on Cloudflare. The Mac is not an origin. Use the cloud app for new records: the local database is a separate copy, with no bidirectional synchronization.

## Authentication

Cloudflare Access protects the `private-finance` website, including pages, server actions and static assets. The native API uses the separate device authentication described below. The reusable **Finance owner only** policy permits only the owner email. Sign in using the email one-time code. Sessions last eight hours. Sign out at `/cdn-cgi/access/logout`.

The Worker additionally validates the JWT signature, issuer, application audience, expiry, application token type and owner email. Identity headers alone grant no access. Authenticated writes require the same Origin as the app. Application responses disable caching. Preview URLs are disabled. Query strings are redacted from Cloudflare logs and traces.

The `/api/mobile/*` Access application uses a reusable bypass policy only to let native requests reach device authentication. The Worker exposes an exact route/method allowlist and directly dispatches those requests outside the RSC server-action handler. Dashboard/transactions require a valid, unrevoked, unexpired device token. Token issuance requires a five-minute, single-use authorization code and S256 PKCE verifier, approved by the owner on the Access-protected `/mobile/authorize` page. Device tokens expire after 90 days and can be revoked on `/mobile`. Native endpoints never accept browser cookies as credentials and have no CORS allowance. See [Android implementation](../android/README.md).

Access resources: the **Finance native API** app matches only `<app hostname>/api/mobile/*`; its reusable **Finance native API device authentication** policy bypasses the browser challenge. Keep the existing **Finance owner only** policy on the rest of the Worker. A native API request without credentials must receive JSON 401, while `/mobile/authorize` without a browser session must redirect to Access.

## Runtime and persistence

Vinext builds the existing Next.js App Router for Workers. One SQLite-backed `FinanceWorkspace` Durable Object owns this single-user workspace. A thin adapter preserves synchronous queries and `transactionSync` atomicity; it does not make a network request per query. Rendering, route handlers and actions run within an AsyncLocalStorage context scoped to that workspace.

`lib/db-schema.ts` defines the existing bookkeeping schema and migrations. Native `better-sqlite3` remains available for local CLI workflows; the Cloudflare build replaces the database and configuration modules with the implementations under `worker/`. Owner/client/account settings and learned classification rules live in durable SQLite instead of writable filesystem files.

Cloudflare SQLite-backed Durable Objects provide point-in-time recovery. Preserve the namespace and the `FinanceWorkspace` class during deployments; deleting or renaming storage is not a deployment step.

## Scheduled work

A trigger fires at minute 30 each hour. The workspace runs bank sync, myDATA sync, invoice drafting and payment matching only at **07:30 Europe/Athens**, including summer/winter time changes. A durable completion date prevents repeating a successful daily run. Bank/myDATA errors remain visible in their existing connection/sync records and generate a sanitized failure log.

Local CSV inbox scanning is replaced by the authenticated CSV upload page. Cloudflare cannot read folders on the Mac. macOS desktop notifications do not run in the cloud; the Alerts page remains available, and the Android app can poll alerts after the owner opts in.

Existing bank consents were imported. A future bank connection may still use the previously registered HTTPS redirect: the existing paste-the-callback workflow works. Changing the bank provider's whitelist requires a separate provider configuration change.

## Deployment

Use Node 24 and pnpm.

```sh
pnpm install
pnpm typecheck
pnpm build:cloud
pnpm test:cloud
pnpm exec cf deploy --prebuilt
```

The source of truth is `cloudflare.config.ts`, which reads the account, Worker, bucket, Access and owner values from the git-ignored `config/deployment.json`. `pnpm deploy:cloud` checks `config/clients.json`, builds, deploys, and sends the clients list as the `CLIENTS_CONFIG` Worker secret. The workspace applies that list on the next request when it has changed, so client changes need no upload: edit the file and deploy. The account is explicitly selected in that configuration. A normal deployment preserves Worker secrets and durable storage.

Cloudflare secrets currently hold `MYDATA_USER_ID`, `MYDATA_SUBSCRIPTION_KEY`, `MYDATA_ENV`, `ENABLEBANKING_APP_ID`, and `ENABLEBANKING_PRIVATE_KEY`. Never put their values in source control. Cloudflare types are generated into the ignored `.cloudflare/types/` directory during typechecking. Local cloud state and build output are also ignored.

## Migration record

On 2026-11-12, a consistent SQLite backup was imported with matching row counts across all 15 tables. Private configuration was imported separately into `workspace_config`.

The source backup and migration files are in the git-ignored `data/cloud-migration/` directory. `scripts/prepare-cloud-migration.ts` creates a consistent backup and private import artifacts; it does not overwrite production. The importer rejects a second import and refuses to overwrite existing transactions. Its temporary credential was removed from Cloudflare after import, so `/__migration` is disabled. Do not reintroduce that secret for normal deploys.

Validated: all eleven main pages in workerd, a persisted server action, private stylesheet serving, exact forecast parity with the source snapshot, JWT acceptance/rejection and cross-origin-write rejection, local VAT/tax/import/search/bank/myDATA regressions, and live Access protection of pages/API/assets. The final email-code login must be completed by the owner; it was not impersonated during deployment.


## Finance tools, files and distribution

Enable R2 on the same account, create the private `private-finance-files` bucket, and bind it as `FINANCE_FILES` using `cloudflare.config.ts`. Do not enable an r2.dev domain, custom public domain or CORS policy. The existing owner Access policy protects browser receipt, recovery and download routes. The existing `/api/mobile/*` bypass remains limited to the Worker's exact path/method allowlist; added native paths authenticate bearer tokens directly before framework dispatch.

Validate with `pnpm typecheck`, `pnpm test:features`, `pnpm test:mobile-api`, `pnpm build:cloud`, then `pnpm test:cloud`. Deploy using the existing cloud command. Build the debug APK with the documented JDK, then run `CLOUDFLARE_ACCOUNT_ID=<account> pnpm publish:android`. The publisher verifies the APK signature, uploads the binary and publishes version/size/SHA-256 metadata to the private bucket. `/mobile` reads this metadata and `/mobile/download` streams the private APK after owner authentication. Preserve the same signing key for updates; this is still a private debug-signed preview.

The next hourly schedule creates the first verified backup, and later schedules keep one per Athens day. The owner can also create one immediately from `/recovery`. Failed backups retain the previous verified snapshot and record a visible failure; backup failures do not prevent bank synchronization at its scheduled hour. See `docs/backup-recovery.md` for the tested recovery procedure and limits.

On 2026-11-13, R2 was enabled and the private bucket was provisioned in WEUR. A Worker version deployed the finance tools and `FINANCE_FILES` binding. Android 0.3.0 (code 3) was published. Live anonymous checks confirmed owner Access redirects for all new browser/download routes and JSON 401 for native API reads and writes without device credentials. The first production backup runs on the next hourly schedule or an owner-initiated recovery check.
