# Finance for Android

Android-first Kotlin Multiplatform companion for the private Cloudflare finance workspace. The first release provides tax preparation summary, paginated EUR transactions with Greek-aware description search and scope filters, alerts, notification preferences and connected-device sign-in/sign-out. Bookkeeping changes and detailed tax preparation open the protected website.

## Build

Use JDK 21 (Android Studio's bundled JBR works), the Android SDK and the checked-in Gradle wrapper. `local.properties` should contain your SDK path and is ignored by Git. Gradle dependencies and wrapper versions are pinned in `gradle/libs.versions.toml` and `gradle/wrapper/gradle-wrapper.properties`; the distribution SHA-256 is verified.

```sh
./gradlew :shared:jvmTest :app:assembleDebug :app:lintDebug
# With an emulator or phone connected:
./gradlew :app:connectedDebugAndroidTest
# On a Mac with Xcode installed:
./gradlew :shared:compileKotlinIosSimulatorArm64
```

Debug APK: `app/build/outputs/apk/debug/app-debug.apk`. Android 8.0/API 26 or later is supported. This is a development build signed with the local Android debug key. A store release needs a separate release signing setup; no signing credentials are committed.

## Architecture

- `shared/commonMain/model`: typed, versioned wire models. Amounts are `Long` integer cents and unconfirmed values stay nullable.
- `shared/commonMain/data`: Ktor transport with HTTPS-only origins, no redirects, no cookie jar, bounded responses, explicit errors and no request/body/token logging.
- `shared/commonMain/domain`: repository and secure-session interfaces. Unauthorized responses clear only the matching session, preserving a newer sign-in. Coroutine cancellation remains cancellation.
- `app`: Android composition root, Keystore storage, browser authentication, WorkManager and lifecycle ViewModel. Secure storage, cryptography and API work run off the UI thread. Manual constructor injection keeps dependencies explicit.
- `app/ui`: Material 3 shell, separate screens, reusable rows and formatting. Composables receive immutable state and callbacks; network calls never run inside them. Financial amounts use decimal formatting, not floating point.

The shared module targets Android, JVM and iOS device/simulator. JVM runs the common tests. Native HTTP engines stay platform dependencies (OkHttp and Darwin). There is no iOS application shell yet. Financial calculations stay authoritative in the existing server code.

The Android UI reuses the workspace's Ink & mist colors with system light/dark mode and native typography. Phones use four bottom destinations; wider windows use a navigation rail. Lazy lists have stable record IDs, requests are cancellable, and errors have retry actions. A failed refresh preserves the last view with an explicit stale-data message and timestamp. No financial records persist across process death. This is a read-only online companion, with no write queue or background financial-data cache.

## Sign-in and security

The API origin is the `origin` in `config/deployment.json`, read at build time.

1. The phone generates a cryptographic PKCE verifier and state, encrypts the pending attempt, and opens `/mobile/authorize` in a browser Custom Tab.
2. Cloudflare Access authenticates the workspace owner (the `ownerEmail` in `config/deployment.json`). The owner explicitly approves the phone.
3. A five-minute, one-use authorization code returns through `com.localfinance.tracker://auth/callback`. The app checks the exact callback and state, then exchanges the code with the secret verifier. Intercepting the custom scheme alone cannot redeem the code.
4. The server creates a random device token valid for 90 days, stored server-side only as a hash. Android encrypts it using an AES-GCM key held by Android Keystore.
5. Sign-out revokes the token and erases local credentials. If offline, local sign-out still completes and directs the owner to revoke from the website. The website's Android page can revoke any phone.

The narrowly scoped Cloudflare Access application for `/api/mobile/*` lets native requests reach application authentication without a browser-cookie challenge. Every data route requires a valid device token. Token exchange requires a valid one-use code and PKCE verifier. The owner approval page and all other web routes remain behind owner-only Cloudflare Access. Native requests are dispatched directly to handlers, outside the web server-action dispatcher. The API does not support browser CORS.

| Route | Method | Authentication |
| --- | --- | --- |
| `/api/mobile/token` | POST | Authorization code + PKCE verifier; JSON only |
| `/api/mobile/dashboard` | GET | Expiring, revocable device token |
| `/api/mobile/transactions` | GET | Expiring, revocable device token |
| `/api/mobile/session` | DELETE | Device token being revoked |

Standard platform TLS checks certificates and hostnames. There is no trust-all manager or trust-on-first-use pin tied to Cloudflare's rotating certificates. Requests never follow a redirect with credentials. Screenshots/task previews are blocked; backup and device-transfer extraction are excluded. Notification details are hidden by default and lock-screen visibility is private.

## Background updates

WorkManager checks alerts approximately every 15 minutes with a connected-network constraint and bounded retries. Android may delay work. Notifications are opt-in, follow server-provided quiet hours/timezone, and deduplicate alert IDs. The old prototype JobScheduler task is cancelled on upgrade. This is polling, not push or real-time bank activity.

## Validation

Common tests cover integer/null preservation, contracts, response bounds, redirect rejection, pagination parameters, cancellation and session invalidation, offline sign-out, token exchange and quiet hours. Instrumented tests cover real Android Keystore persistence, callback/PKCE state, unknown tax figures and stale-data feedback. Backend tests cover owner approval, expiry, one-use exchange, revocation, cursor ordering, Greek search and rejection of forged server-action headers.

Actual owner email-code sign-in on a personal phone is a manual acceptance step. There is no embedded development account or production authentication bypass in the APK.

Verified on the dedicated Android 14/API 34 emulator: four instrumented tests pass; the sign-in screen also remains accessible with 200% text and dark appearance. The shared iOS simulator target compiles, and the minified unsigned release build succeeds. Owner sign-in on a personal device remains manual.

## Version 0.3: daily finance tools

The Plan tab reads recorded provider balances, shows account freshness and failure flags, and subtracts an explicit tax reserve, buffer and owner-confirmed recurring bills over 30 days. Missing or duplicate mapped EUR balances keep the total unconfirmed. Estimates assume no future income, exclude other currencies and unconfirmed patterns, and retain overdue bills until their due dates are moved. Recurring patterns require at least three monthly/quarterly occurrences; confirmation, amount/date edits, pausing and moving to the next period are available natively. Full manual bill creation is on the website.

Transactions support category, note and accountant flag writes with a server-side revision check. A conflicting write keeps the editor open and requires refreshing the transaction. No offline mutation queue is used. Camera capture uses the system camera and a scoped FileProvider, document selection uses the system picker, and ACTION_SEND accepts JPEG/PNG/PDF. Receipt uploads are explicit, limited to 8 MB, authenticated, and checked by file signature on the server. Captured camera files stay in private cache until uploaded/discarded, with abandoned captures cleaned on later capture. Receipts can be attached to the selected transaction or sent to the inbox; original document inspection and inbox linking are available on the website. There is no OCR or automatic tax treatment in this release.

New mobile endpoints: GET/POST `/api/mobile/planning`, PATCH `/api/mobile/transaction`, GET/POST `/api/mobile/receipts`. All are directly dispatched before the framework's server-action handler. Notifications also surface possible recurring price increases and duplicate charges, explicitly labelled as checks rather than conclusions.

The owner-protected `/mobile` page provides the current APK and manual update instructions. Install updates over the existing app with the same signing certificate. This remains a debug-signed private preview, not a Play Store release. Settings includes a link to check for updates.
