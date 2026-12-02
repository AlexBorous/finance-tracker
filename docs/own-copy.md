# ☁️ Run your own copy

This app is built for one person: **you**. You deploy your own copy to your own Cloudflare account, so your books, bank links and keys stay with you and nobody else can peek. 🔒

**You'll need:** 🟢 Node 24 and pnpm, ☁️ a free Cloudflare account, ⏱️ about an hour, and ☕ a coffee. The phone app is optional and needs Android Studio.

## 1. 📦 Get the code

```sh
git clone <repo> finance-tracker && cd finance-tracker
pnpm install
pnpm exec cf auth login
```

If you use more than one Cloudflare login, `cf auth login` can save it under a profile name. Put that name in `profile` in `deployment.json` (step 3) and the scripts will use it. Otherwise leave `profile` out.

## 2. 🛠️ Prepare Cloudflare

In the Cloudflare dashboard:

1. 🆔 Copy your **Account ID** (Workers & Pages, right-hand side).
2. 🌐 Note your **workers.dev subdomain** (Workers & Pages → Settings). Your app will live at `https://<worker-name>.<subdomain>.workers.dev`.
3. 🪣 Turn on **R2** and create a private bucket, for example `private-finance-files`. Don't connect a public domain to it.

## 3. 📝 Fill in your details

Copy each `*.example.json` in `config/` to the same name without `.example`, and fill it in. Everything in `config/` except the examples is git-ignored, so it never ends up on GitHub.

| File | What goes in it |
| --- | --- |
| `settings.json` | Your name, ΑΦΜ, ΔΟΥ, IBAN, invoice series |
| `clients.json` | Your clients |
| `accounts.json` | Your bank accounts |
| `deployment.json` | Account ID, Worker name, bucket name, app URL (`origin`) and your email |

Write `ownerEmail` in lowercase and don't change it after you deploy: it also names your cloud workspace, so a different email opens an empty one (your books stay under the old email). ✉️

In `deployment.json`, leave `accessIssuer` and `accessAudience` as the example values for now. You'll fill them in at step 5. Until then the app turns away every request, so it's never open to anyone. 🙅

**Optional extras** (easiest to add now, before step 4):

- 🏦 **Live bank feeds:** register your own app at [Enable Banking](https://enablebanking.com) in restricted mode, linking only your own accounts. Set the redirect URL to any https page you own (a 404 page is fine). Put the downloaded `<app-id>.pem` in `config/` and `ENABLEBANKING_APP_ID=<app-id>` in `.env.local`.
- 🧾 **myDATA:** put your own `MYDATA_USER_ID` and `MYDATA_SUBSCRIPTION_KEY` in `.env.local`. The app's **Tax & receipts** page explains how to get them.

Then create your local books:

```sh
pnpm db:init
```

## 4. 🚢 Deploy and load your books

```sh
pnpm deploy:cloud
pnpm import:cloud
```

`import:cloud` is a one-time move-in 🏠. It uploads your settings, accounts, clients and any bank or myDATA keys, loads your local books into the cloud, then throws away its one-time key. Running it again is refused, so it can never overwrite your books.

## 5. 🔐 Lock it to your email

In Cloudflare **Zero Trust**:

1. 🏷️ Pick a team name. Your issuer is `https://<team>.cloudflareaccess.com`.
2. ✉️ Add an Access policy that allows only your email, using the one-time email code login.
3. 🛡️ Add a self-hosted Access application for your app's hostname with that policy. Copy its **Application Audience (AUD) tag**.
4. 📱 Phone app only: add a second application for the path `/api/mobile/*` on the same hostname, with a **Bypass** policy. The app checks phone sign-ins itself on those routes.

Put the issuer and AUD tag in `deployment.json`, then deploy again:

```sh
pnpm deploy:cloud
```

🎉 Open your app URL, sign in with your email code, and you're in!

## 6. 🏦 Connect your banks

Skip this if you didn't set up Enable Banking.

1. Open **Bank connections** in the app's sidebar.
2. Pick your bank and tap connect. You'll approve read-only access at the bank's own site.
3. After approving, you land on your redirect page. Copy that page's full address from the browser bar and paste it into the Bank connections page. ✅
4. Map each bank account to one of your `accounts.json` accounts.

Bank access lasts up to 180 days depending on the bank. The app warns you 14 days before it runs out, and you repeat these steps to renew. 🔁

Added Enable Banking or myDATA after step 4? Send the keys to your Worker by hand (replace `<worker>` with your Worker name). The values aren't printed:

```sh
pnpm exec cf workers secrets update ENABLEBANKING_APP_ID --worker <worker> --type secret_text --text "<app-id>" -q
pnpm exec cf workers secrets update ENABLEBANKING_PRIVATE_KEY --worker <worker> --type secret_text --text "$(cat config/<app-id>.pem)" -q
```

myDATA works the same way with `MYDATA_USER_ID` and `MYDATA_SUBSCRIPTION_KEY`.

## 7. 📱 Phone app (optional)

The Android build reads your URL and email from the same `deployment.json`, so it only ever talks to your copy. Build it and put it in your bucket:

```sh
cd android && ./gradlew :app:assembleDebug && cd ..
pnpm publish:android
```

Then download it from the **Android app** page of your app. Build requirements are in [android/README.md](../android/README.md).

## 🤖 What happens on its own

Every morning at 07:30 Athens time ☀️ the app syncs your banks, pulls myDATA, drafts invoices and matches payments. It also keeps a verified daily backup.

## ⬆️ Updates

Pull the latest code and run `pnpm deploy:cloud`. Your data stays right where it is. 🙌
