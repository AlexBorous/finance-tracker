# Run your own copy

This app is built for one person. To use it, you deploy your own copy to your own Cloudflare account. Your books, bank links and keys stay in your account, and nobody else can see them.

You need Node 24, pnpm, a free Cloudflare account and about an hour. The phone app is optional and needs Android Studio.

## 1. Get the code

```sh
git clone <repo> finance-tracker && cd finance-tracker
pnpm install
pnpm exec cf auth login
```

## 2. Prepare Cloudflare

In the Cloudflare dashboard:

1. Copy your **Account ID** (Workers & Pages, right-hand side).
2. Note your **workers.dev subdomain** (Workers & Pages → Settings). Your app will live at `https://<worker-name>.<subdomain>.workers.dev`.
3. Turn on **R2** and create a private bucket, for example `private-finance-files`. Don't connect a public domain to it.

## 3. Fill in your details

Copy each example file in `config/` and fill it in. These files are git-ignored.

- `settings.json`: your name, ΑΦΜ, ΔΟΥ, IBAN, invoice series
- `clients.json`: your clients
- `accounts.json`: your bank accounts
- `deployment.json`: your account ID, Worker name, bucket name, app URL and email

In `deployment.json`, leave `accessIssuer` and `accessAudience` as the example values for now. You fill them in at step 5. Until then the app refuses every request, so it is never open to anyone.

Optional: for live bank feeds, register your own Enable Banking app (see the README), put its `.pem` in `config/` and `ENABLEBANKING_APP_ID` in `.env.local`. For myDATA, put your own `MYDATA_USER_ID` and `MYDATA_SUBSCRIPTION_KEY` in `.env.local`. You can also add these later.

Then create your local books:

```sh
pnpm db:init
```

## 4. Deploy and load your books

```sh
pnpm deploy:cloud
pnpm import:cloud
```

`import:cloud` runs once. It uploads your settings, accounts, clients and any bank or myDATA keys, loads the local books into the cloud workspace, then removes the one-time import key. Running it a second time is refused, so it can't overwrite your books.

## 5. Lock it to your email

In Cloudflare **Zero Trust**:

1. Pick a team name. Your issuer is `https://<team>.cloudflareaccess.com`.
2. Add an Access policy that allows only your email, using the one-time email code login.
3. Add a self-hosted Access application for your app's hostname with that policy. Copy its **Application Audience (AUD) tag**.
4. For the phone app only: add a second application for the path `/api/mobile/*` on the same hostname, with a **Bypass** policy. The app checks phone sign-ins itself on those routes.

Put the issuer and AUD tag in `deployment.json`, then deploy again:

```sh
pnpm deploy:cloud
```

Open your app URL, sign in with your email code, and you're in. Bank sync, myDATA and invoice drafts run on their own every morning at 07:30 Athens time.

## 6. Phone app (optional)

The Android build reads your URL and email from the same `deployment.json`, so it connects only to your copy. Build it and put it in your bucket:

```sh
cd android && ./gradlew :app:assembleDebug && cd ..
pnpm publish:android
```

Then download it from the **Android** page of your app. See [android/README.md](../android/README.md) for build requirements.

## Updates

Pull the latest code and run `pnpm deploy:cloud`. Your data stays in place.
