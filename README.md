# 💶 Finance tracker

Your own private money HQ for Greek freelancers 🇬🇷: income, expenses, invoices, VAT and tax planning, with Eurobank and Revolut (personal and business) in one place.

Everything runs on **your own** Cloudflare account. Your books, bank links and keys never leave it. 🔒

## 🚀 Get started

Pick your path:

| | Path | What you get |
| --- | --- | --- |
| ☁️ | **[Run your own cloud copy](docs/own-copy.md)** (recommended) | The full app online, locked to your email, with daily bank sync, myDATA, invoice drafts and the Android app 📱 |
| 💻 | **Local only** (below) | The app on your Mac at http://127.0.0.1:3456. Great for trying it out or developing |

Already deployed? Open the `origin` URL from your `config/deployment.json` and sign in with your email code. ✉️ How the cloud setup works under the hood: [deployment and operations](docs/cloudflare-deployment.md).

### 💻 Local only

1. 📝 Copy the example files in `config/` and fill them in. They're git-ignored, so they stay on your machine:
   - `settings.json`: your name, ΑΦΜ, ΔΟΥ, the IBAN printed on invoices, invoice series
   - `clients.json`: your clients (ΑΦΜ, monthly net fee, issue day, payment terms)
   - `accounts.json`: your accounts (the defaults match Eurobank and Revolut, personal and business)
   - optional: `rules.local.json` for your own categorisation rules
2. 🗄️ Run `pnpm db:init` (run it again whenever you edit the config)
3. ▶️ Run `pnpm dev`, then open http://127.0.0.1:3456

The local copy keeps its data in the git-ignored `data/finance.db`. It doesn't sync with a cloud copy.

## 📱 Android companion

Summary, Transactions, Plan, Alerts and Settings in your pocket, with browser sign-in, revocable device access and optional alerts. Install the APK from your app's **Android app** page, tap **Sign in securely**, approve the phone in the browser, and you're in. Details: [Android architecture, build and tests](android/README.md).

## Monthly routine (~10 minutes)

Press `/` outside a form field to focus the search at the top of any page. Search tasks such as “year end” or “VAT”, or find transactions, clients, invoice numbers, MARKs, ΑΦΜs and accountant answers. Greek record search ignores accents and capitalization. Search results open the matching record directly. The sidebar groups daily tasks, tax work and data imports, with the current page highlighted.

Invoices can be filtered to drafts, unpaid, overdue or paid. Long pages have section shortcuts; accountant messages and invoice fields have copy buttons. Actions show a pending label while saving. Motion is limited to 160ms button feedback and 200ms notice/detail fades, with reduced-motion support; financial charts render immediately. Verification: `pnpm tsx scripts/tests/search.test.ts`, then `pnpm build` and `pnpm tsx scripts/tests/ux-routes.test.ts`.

1. **Import** the CSV statements (Import page, or drop them in `data/imports/<account-id>/` and run `pnpm ingest --inbox`).
2. **Review** what the rules couldn't place. "Ask accountant" sends a transaction to the audit queue.
3. **Invoices** → Draft. Open each draft, type the fields into timologio, then paste the MARK back.
   Incoming payments are matched to invoices automatically on the next import.
4. **Accountant**: copy the ready-made message with all open questions, send it, and record the answers.

## How invoices are calculated

net + 24% VAT = invoice total. A client with books withholds 20% ΠΦΕ on net fees above 300€, so the bank receives total − withholding.
A payment of the full total is linked but flagged, because the client may not have withheld.

## Live bank feeds (Enable Banking)

Read-only open-banking access, so you don't export statements by hand. Setup is on the **Banks** page:
register your own Enable Banking app, link your own accounts (restricted mode: it can only read those),
put `<app-id>.pem` in `config/`, and put `ENABLEBANKING_APP_ID` in `.env.local`. Then connect each bank from the Banks page.

- **Test first with a sandbox app:** `pnpm dev:sandbox` runs on http://127.0.0.1:3457 with a separate `data/sandbox.db`, and connects to Enable Banking's Mock ASPSP. A sandbox app can't write into your real books, and a production app can't write into the sandbox file.
- **Redirect:** register any https URL on your Enable Banking app (localhost isn't accepted). After approving at the bank, paste the address you land on into the Banks page.
- `pnpm sync` pulls booked transactions (the first run goes back up to 90 days). Rows you already imported from a CSV are recognised, not doubled.
- Consent lasts up to 180 days, depending on the bank. The Banks page and the nightly notification warn you 14 days before it ends.
- Eurobank is supported. Revolut isn't confirmed yet: it shows up in the bank list (GR or LT) if Enable Banking offers it; otherwise keep using CSV.

## Local nightly automation

`pnpm schedule:install` adds a macOS job that runs every day at 07:30: bank sync → CSV inbox → invoice draft.
macOS shows a notification when something needs you (review, invoice to issue, overdue payment, bank link to renew).
Log: `data/nightly.log`. To remove it, see the top of `scripts/install-schedule.sh`.

## Year-end planning

The overview shows a personal electronic-receipts summary. On **AADE → Planning year**, save your full-year receipts income basis, a consolidated eligible receipts total, its confirmation date, and its source. These are local planning inputs, not a filing or a live E1 receipts feed. The standard target is 30% (up to €20,000) and potential extra tax is 22% of the uncovered target. Reduced requirements, exemptions and the seized-account cap require confirmation for your circumstances.

For freelancers, the business component of the income basis must include any applicable minimum net income under articles 28A–28D. Bank deposits and invoice turnover are not that basis. The planner never assumes that business purchases cover personal receipts or that an invoice makes its VAT deductible. It also shows recorded withholding without duplicating linked myDATA invoices, unpaid invoices, net EUR ΕΦΚΑ payments, records awaiting review, and invoices over €500 net without a matched bank payment. Missing matches are evidence to check, not a determination of non-deductibility. You can add a year-end review question to the local accountant queue.

Rules reviewed for 2025–2026 on 2026-11-11 against the [Ministry income tax guide](https://minfin.gov.gr/forologiki-politiki/forologikos-odigos/forologia-eisodimatos/) and [AADE E1 instructions for tax year 2025](https://www.aade.gr/sites/default/files/2026-03/Odigies_E1_2026_0.pdf). Other years display a verification warning. Tests: `pnpm tsx scripts/tests/tax-plan.test.ts` (uses a disposable database).

## Roadmap

- **Phase 2:** read-only myDATA sync. It fills in the MARK automatically, pulls vendor invoices issued to your ΑΦΜ (input VAT), and runs as a nightly job.
- **Phase 3:** VAT/ΕΦΚΑ reports and an export pack for the accountant.

Not tax advice. Anything uncertain goes to the audit queue.

The tax page opens one task at a time: VAT, personal receipts, checks, or invoices. The VAT workbench explains the recorded difference and provides local payment/credit and purchase scenarios. It never labels the invoice difference as an outstanding AADE debt. Business purchase categories and vendor VAT treatment are separate: passenger-car leasing can be recorded as a full business purchase while its VAT remains excluded. Equipment purchase values do not imply immediate tax expensing rather than depreciation. Accountant starter questions and generated follow-ups are in Greek.

Tests: `pnpm test` runs every unit test, each on its own temporary database, so your books are never touched. `pnpm test:smoke` builds both apps and checks every page in Next.js and in the Cloudflare runtime. To check a production build while the dev server is running, use `NEXT_BUILD_DIR=.next-check FINANCE_DB=/tmp/finance-build-test.db pnpm build`, then `NEXT_BUILD_DIR=.next-check pnpm tsx scripts/tests/ux-routes.test.ts`.

### Cash plan, receipts and recovery

`/planning` shows a 30-day EUR cash plan with explicit tax reserve/buffer inputs, confirmed recurring bills, suggestions from payment history and bank freshness. `/receipts` stores private photo/PDF originals and links them to transactions. Android 0.3 adds the Plan tab, transaction edits with conflict protection, accountant flags, camera/document receipt capture and sharing from other apps. `/mobile` hosts the owner-protected APK download. `/recovery` creates and verifies cloud snapshots, including independent receipt copies. See [backup and recovery](docs/backup-recovery.md) for storage and recovery limits. Run `pnpm test:features` for domain and API boundary checks; cloud integration is covered by `pnpm test:cloud` after `pnpm build:cloud`.
