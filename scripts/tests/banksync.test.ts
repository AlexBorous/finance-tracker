/** Offline test of the bank sync against a fake Enable Banking API. Uses only a temporary database. Run: pnpm tsx scripts/tests/banksync.test.ts */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Before the app modules load, so they never open the real data/finance.db.
process.env.FINANCE_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "finance-banksync-test-")), "test.db");
const { EnableBanking, makeJwt } = await import("../../lib/enablebanking");
const { completeConnection, startConnection, syncAll, bankSyncSummary } = await import("../../lib/banksync");
const { importCsv } = await import("../../lib/importer");
const { getDb } = await import("../../lib/db");

async function main() {
  const db = getDb();
  db.prepare("INSERT OR IGNORE INTO accounts (id,name,institution,scope) VALUES ('eurobank-business','Eurobank business','eurobank','business')").run();
  db.prepare("INSERT OR IGNORE INTO accounts (id,name,institution,scope) VALUES ('eurobank-personal','Eurobank personal','eurobank','personal')").run();

  // 1. JWT is RS256, kid = app id, verifiable with the public key.
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const jwt = makeJwt("app-123", pem, 1_800_000_000);
  const [h, b, sig] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url").toString()), { typ: "JWT", alg: "RS256", kid: "app-123" });
  const body = JSON.parse(Buffer.from(b, "base64url").toString());
  assert.equal(body.aud, "api.enablebanking.com"); assert.equal(body.exp - body.iat, 3600);
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${h}.${b}`), publicKey, Buffer.from(sig, "base64url")));

  // 2. Fake API.
  const calls: string[] = [];
  let authState = "";
  let environment = "PRODUCTION";
  let redirectSeen = "";
  const txs = [
    { entry_reference: "E1", transaction_amount: { amount: "1352.00", currency: "EUR" }, credit_debit_indicator: "CRDT", status: "BOOK", booking_date: "2026-11-20", debtor: { name: "ACME CONSULTING AE" }, remittance_information: ["ΤΙΜ 23"] },
    { entry_reference: "E2", transaction_amount: { amount: "250.00", currency: "EUR" }, credit_debit_indicator: "DBIT", status: "BOOK", booking_date: "2026-11-03", creditor: { name: "e-EFKA" }, remittance_information: ["ΠΛΗΡΩΜΗ ΕΦΚΑ"] },
    { entry_reference: "E3", transaction_amount: { amount: "9.99", currency: "EUR" }, credit_debit_indicator: "DBIT", status: "PDNG", booking_date: null, creditor: { name: "Netflix" } },
  ];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    const u = new URL(url); calls.push(`${init?.method} ${u.pathname}`);
    assert.match(String((init?.headers as Record<string, string>).Authorization), /^Bearer ey/);
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (u.pathname === "/application") return json({ environment, redirect_urls: ["https://example.org/bank-callback"] });
    if (u.pathname === "/aspsps") return json({ aspsps: [{ name: "Eurobank", country: "GR", psu_types: ["personal", "business"], maximum_consent_validity: 15552000 }] });
    if (u.pathname === "/auth") { const p = JSON.parse(String(init!.body)); authState = p.state; redirectSeen = p.redirect_url; assert.equal(p.psu_type, "business"); return json({ url: "https://auth.example/start", authorization_id: "a1" }); }
    if (u.pathname === "/sessions") return json({ session_id: "S1", accounts: [{ uid: "U1", account_id: { iban: "GR00TEST" }, name: "Business", currency: "EUR" }], aspsp: { name: "Eurobank", country: "GR" }, psu_type: "business", access: { valid_until: "2027-05-01T00:00:00Z" } });
    if (u.pathname === "/accounts/U1/transactions") {
      // two pages to exercise continuation_key
      return u.searchParams.get("continuation_key") ? json({ transactions: txs.slice(2), continuation_key: null }) : json({ transactions: txs.slice(0, 2), continuation_key: "K2" });
    }
    if (u.pathname === "/accounts/U1/balances") return json({ balances: [{ name: "Booked", balance_amount: { amount: "4321.10", currency: "EUR" }, balance_type: "CLBD", reference_date: "2026-11-21" }] });
    return new Response("not found", { status: 404 });
  }) as unknown as typeof fetch;
  const eb = new EnableBanking("app-123", pem, fakeFetch);

  // 3. A CSV already holds the ΕΦΚΑ payment (dated a day later, as banks sometimes do).
  importCsv("Ημ/νία;Περιγραφή;Χρέωση;Πίστωση\n04/11/2026;ΠΛΗΡΩΜΗ e-ΕΦΚΑ;250,00;\n", "eurobank-business", "old.csv");

  // 4. Guard: a production app must not write into a test/sandbox database.
  await assert.rejects(startConnection("Eurobank", "GR", "business", eb), /PRODUCTION Enable Banking app/);
  environment = "SANDBOX";

  // Connect + sync. Redirect URL comes from the app's registered list.
  const url = await startConnection("Eurobank", "GR", "business", eb);
  assert.equal(redirectSeen, "https://example.org/bank-callback");
  assert.equal(url, "https://auth.example/start");
  const done = await completeConnection("CODE", authState, eb);
  assert.equal(done.accounts, 1);
  const mapped = db.prepare("SELECT account_id FROM bank_accounts WHERE uid='U1'").get() as { account_id: string };
  assert.equal(mapped.account_id, "eurobank-business", "auto-mapped to the only Eurobank business ledger account");

  const r1 = await syncAll(eb, new Date("2026-11-21T08:00:00Z"));
  assert.deepEqual(r1, [{ account: "eurobank-business", fetched: 3, inserted: 1, matchedCsv: 1, pending: 1 }]);
  const r2 = await syncAll(eb, new Date("2026-11-22T08:00:00Z"));
  assert.equal(r2[0].inserted + r2[0].matchedCsv, 0, "second sync adds nothing");

  const rows = db.prepare("SELECT date, amount_cents, category, source FROM transactions WHERE account_id='eurobank-business' ORDER BY date").all();
  assert.equal(rows.length, 2, "ΕΦΚΑ counted once, income once, pending skipped");
  const bal = db.prepare("SELECT balance_cents FROM bank_accounts WHERE uid='U1'").get() as { balance_cents: number };
  assert.equal(bal.balance_cents, 432110);

  assert.equal(bankSyncSummary(r2).ok,true);
  db.prepare("UPDATE bank_connections SET last_error='Provider unavailable'").run();
  assert.equal(bankSyncSummary([]).ok,false);
  assert.match(bankSyncSummary([]).message,/failed or need renewed access/);
  db.prepare('UPDATE bank_connections SET last_error=NULL').run();
  db.prepare("UPDATE bank_accounts SET balance_error='Balance refresh failed'").run();
  assert.match(bankSyncSummary(r2).message,/could not be refreshed/);
  db.prepare('UPDATE bank_accounts SET balance_error=NULL').run();

  // 5. Reverse: a CSV imported after the feed must not duplicate the income row.
  const imp = importCsv("Ημ/νία;Περιγραφή;Χρέωση;Πίστωση\n20/11/2026;ΕΙΣΕΡΧΟΜΕΝΟ ΕΜΒΑΣΜΑ;;1.352,00\n", "eurobank-business", "new.csv");
  assert.equal(imp.inserted, 0); assert.equal(imp.duplicates, 1);

  // 6. Expired consent is detected.
  db.prepare("UPDATE bank_connections SET valid_until='2026-01-01T00:00:00Z'").run();
  await syncAll(eb, new Date("2026-11-23T08:00:00Z"));
  assert.equal((db.prepare("SELECT status FROM bank_connections").get() as { status: string }).status, "expired");

  assert.equal(bankSyncSummary([]).ok,false);
  console.log("calls:", calls.join(", "));
  console.log(rows);
  console.log("ALL BANK SYNC TESTS PASSED");
}
main().catch((e) => { console.error(e); process.exit(1); });
