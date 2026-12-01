import crypto from "node:crypto";
import { getDb, isSandboxDb } from "./db";
import { parseAmount } from "./money";
import { classify, getRules } from "./rules";
import { matchInvoicePayments } from "./invoices";
import { EnableBanking, getAppConfig, type EbTransaction } from "./enablebanking";

export interface Connection {
  id: number; bank: string; country: string; psu_type: string; session_id: string | null; valid_until: string | null;
  status: string; auth_state: string | null; created_at: string; last_sync_at: string | null; last_error: string | null;
}

/** Step 1: ask the bank for consent. Returns the URL to open in the browser. */
export async function startConnection(bank: string, country: string, psuType: "personal" | "business", eb = EnableBanking.fromEnv()) {
  const app = await eb.application();
  // Never let mock sandbox data into your real books, nor real bank data into the sandbox file.
  const sandboxApp = app.environment === "SANDBOX";
  if (sandboxApp && !isSandboxDb()) throw new Error("This is a SANDBOX Enable Banking app. Run `pnpm dev:sandbox` (separate database) to test it.");
  if (!sandboxApp && isSandboxDb()) throw new Error("This is a PRODUCTION Enable Banking app but the sandbox database is open. Use `pnpm dev`.");
  const redirectUrl = getAppConfig().redirectUrl ?? app.redirect_urls?.[0];
  if (!redirectUrl) throw new Error("Your Enable Banking app has no redirect URL. Add an https one in the Control Panel.");
  const { aspsps } = await eb.listBanks(country || undefined);
  const aspsp = aspsps.find((a) => a.name === bank && (!country || a.country === country));
  if (!aspsp) throw new Error(`${bank} is not offered by Enable Banking in ${country}`);
  // Ask for the longest consent the bank allows (often 180 days), capped at 180.
  const days = Math.min(180, Math.floor((aspsp.maximum_consent_validity ?? 90 * 86400) / 86400));
  const validUntil = new Date(Date.now() + days * 86400_000).toISOString();
  const state = crypto.randomUUID();
  const { url } = await eb.startAuth({ bank, country: aspsp.country, psuType, validUntil, state, redirectUrl });
  getDb()
    .prepare("INSERT INTO bank_connections (bank, country, psu_type, auth_state, valid_until) VALUES (?, ?, ?, ?, ?)")
    .run(bank, country, psuType, state, validUntil);
  return url;
}

/**
 * Step 2: the bank redirects back with ?code=…&state=…  (or you paste that URL).
 * Creates the session and remembers the accounts it exposes.
 */
export async function completeConnection(code: string, state: string, eb = EnableBanking.fromEnv()) {
  const db = getDb();
  const conn = db.prepare("SELECT * FROM bank_connections WHERE auth_state = ?").get(state) as Connection | undefined;
  if (!conn) throw new Error("This bank link was not started from this app (unknown state). Start again from the Connect page.");
  const s = await eb.createSession(code);
  const upsert = db.prepare(`
    INSERT INTO bank_accounts (uid, connection_id, iban, name, currency, account_id) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET connection_id = excluded.connection_id, iban = excluded.iban, name = excluded.name
  `);
  db.transaction(() => {
    db.prepare("UPDATE bank_connections SET session_id = ?, valid_until = ?, status = 'active', auth_state = NULL, last_error = NULL WHERE id = ?")
      .run(s.session_id, s.access.valid_until, conn.id);
    for (const a of s.accounts) {
      upsert.run(a.uid, conn.id, a.account_id?.iban ?? null, a.name ?? a.product ?? null, a.currency ?? "EUR", guessLedgerAccount(conn.bank, conn.psu_type));
    }
  })();
  return { connectionId: conn.id, accounts: s.accounts.length };
}

/** Map to the ledger account ids from config/accounts.json when unambiguous. */
function guessLedgerAccount(bank: string, psuType: string): string | null {
  const institution = /revolut/i.test(bank) ? (psuType === "business" ? "revolut-business" : "revolut") : /eurobank/i.test(bank) ? "eurobank" : null;
  if (!institution) return null;
  const rows = getDb().prepare("SELECT id FROM accounts WHERE institution = ? AND scope = ?").all(institution, psuType) as { id: string }[];
  return rows.length === 1 ? rows[0].id : null;
}

function describe(t: EbTransaction): string {
  const counterparty = t.credit_debit_indicator === "DBIT" ? t.creditor?.name : t.debtor?.name;
  const parts = [...(t.remittance_information ?? []), t.note, counterparty, t.bank_transaction_code?.description]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  return [...new Set(parts)].join(" · ") || "(no description)";
}

export interface SyncResult { account: string; fetched: number; inserted: number; matchedCsv: number; pending: number }

/** Pull booked transactions for every mapped account of every active connection. */
export async function syncAll(eb = EnableBanking.fromEnv(), today = new Date(), opts: { full?: boolean; from?: string } = {}): Promise<SyncResult[]> {
  const db = getDb();
  const results: SyncResult[] = [];
  const conns = db.prepare("SELECT * FROM bank_connections WHERE status = 'active'").all() as Connection[];
  const rules = getRules();

  for (const conn of conns) {
    if (conn.valid_until && conn.valid_until < today.toISOString()) {
      db.prepare("UPDATE bank_connections SET status = 'expired' WHERE id = ?").run(conn.id);
      continue;
    }
    // Overlap a week so late-booked transactions are caught; first sync goes back 90 days (most banks' limit).
    const from = new Date(conn.last_sync_at && !opts.full ? Date.parse(conn.last_sync_at + "Z") - 7 * 86400_000 : today.getTime() - 89 * 86400_000);
    const dateFrom = opts.from ?? from.toISOString().slice(0, 10);
    const accounts = db.prepare(`
      SELECT b.uid, b.account_id, a.scope FROM bank_accounts b JOIN accounts a ON a.id = b.account_id WHERE b.connection_id = ?
    `).all(conn.id) as { uid: string; account_id: string; scope: "personal" | "business" }[];

    try {
      for (const acc of accounts) {
        const r: SyncResult = { account: acc.account_id, fetched: 0, inserted: 0, matchedCsv: 0, pending: 0 };
        const seen = new Map<string, number>(); // repeats of identical transactions within this fetch
        for await (const page of eb.transactions(acc.uid, dateFrom)) {
          for (const t of page) {
            r.fetched++;
            if (t.status && t.status !== "BOOK") { r.pending++; continue; }
            const outcome = ingestApiTransaction(acc.account_id, acc.uid, acc.scope, t, rules, seen);
            if (outcome === "inserted") r.inserted++;
            if (outcome === "matched-csv") r.matchedCsv++;
          }
        }
        try {
          const { balances } = await eb.balances(acc.uid);
          const b = balances.find((x) => ["CLBD", "ITAV", "XPCD", "CLAV"].includes(x.balance_type)) ?? balances[0];
          if (b) db.prepare("UPDATE bank_accounts SET balance_cents = ?, balance_date = ?, balance_sync_at=datetime('now'), balance_error=NULL WHERE uid = ?")
            .run(parseAmount(b.balance_amount.amount), b.reference_date ?? today.toISOString().slice(0, 10), acc.uid);
          else db.prepare("UPDATE bank_accounts SET balance_error=? WHERE uid=?").run('No balance returned by bank.',acc.uid);
        } catch { db.prepare("UPDATE bank_accounts SET balance_error=? WHERE uid=?").run('Balance refresh failed. Retry bank sync.',acc.uid); }
        results.push(r);
      }
      db.prepare("UPDATE bank_connections SET last_sync_at = datetime('now'), last_error = NULL WHERE id = ?").run(conn.id);
    } catch (e) {
      db.prepare("UPDATE bank_connections SET last_error = ?, status = CASE WHEN ? THEN 'expired' ELSE status END WHERE id = ?")
        // A history request the bank refuses (too far back) must not mark a working link as expired.
        .run((e as Error).message, !opts.from && /401|403|EXPIRED|consent/i.test((e as Error).message) ? 1 : 0, conn.id);
    }
  }
  matchInvoicePayments();
  return results;
}

/** Never report a failed or unmapped connection as a successful sync. */
export function bankSyncSummary(results:SyncResult[]):{ok:boolean;message:string}{
 const db=getDb();
 const failures=(db.prepare("SELECT COUNT(*) AS n FROM bank_connections WHERE status IN ('expired','error') OR (status='active' AND last_error IS NOT NULL)").get() as {n:number}).n;
 const balanceFailures=(db.prepare("SELECT COUNT(*) AS n FROM bank_accounts b JOIN bank_connections c ON c.id=b.connection_id WHERE b.account_id IS NOT NULL AND c.status='active' AND b.balance_error IS NOT NULL").get() as {n:number}).n;
 const inserted=results.reduce((sum,r)=>sum+r.inserted,0);
 const completed=`Synced ${results.length} account${results.length===1?'':'s'}: ${inserted} new transaction${inserted===1?'':'s'}.`;
 if(failures)return {ok:false,message:`${results.length?completed+' ':''}${failures} bank connection${failures===1?'':'s'} failed or need renewed access. See the connection errors below.`};
 if(!results.length)return {ok:false,message:'No accounts were synced. Connect a bank and map an account first.'};
 if(balanceFailures)return {ok:false,message:`${completed} ${balanceFailures} balance${balanceFailures===1?'':'s'} could not be refreshed. Retry sync before using the cash plan.`};
 return {ok:true,message:completed};
}

/**
 * Insert one booked API transaction.
 * If you already imported the same movement from a CSV (same account, same amount, date within 3 days,
 * not yet claimed by another API row), the CSV row is kept and tagged instead — no double counting.
 */
export function ingestApiTransaction(
  accountId: string, accountUid: string, scope: "personal" | "business", t: EbTransaction, rules = getRules(),
  seen: Map<string, number> = new Map(),
): "inserted" | "duplicate" | "matched-csv" {
  const db = getDb();
  const raw = parseAmount(t.transaction_amount.amount);
  if (raw === null) return "duplicate";
  const amount = t.credit_debit_indicator === "DBIT" ? -Math.abs(raw) : Math.abs(raw);
  const date = (t.booking_date ?? t.value_date ?? t.transaction_date ?? "").slice(0, 10);
  const description = describe(t);
  // Some banks (Eurobank) send no entry_reference: fingerprint the row instead. Two identical rows on the
  // same day (e.g. two equal card payments) are told apart by their order: the 2nd gets "#2", and so on.
  // A fetch always covers whole days, so the numbering is the same on every sync.
  let key = t.entry_reference;
  if (!key) {
    const base = crypto.createHash("sha256").update(`${date}|${amount}|${description}`).digest("hex").slice(0, 24);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    key = n === 1 ? base : `${base}#${n}`;
  }
  const ref = `eb:${accountUid}:${key}`;

  if (db.prepare("SELECT 1 FROM transactions WHERE external_ref = ?").get(ref)) return "duplicate";

  const csvTwin = db.prepare(`
    SELECT id FROM transactions
    WHERE account_id = ? AND amount_cents = ? AND external_ref IS NULL AND source LIKE 'csv:%'
      AND date BETWEEN date(?, '-3 days') AND date(?, '+3 days')
    ORDER BY abs(julianday(date) - julianday(?)) LIMIT 1
  `).get(accountId, amount, date, date, date) as { id: number } | undefined;
  if (csvTwin) {
    db.prepare("UPDATE transactions SET external_ref = ? WHERE id = ?").run(ref, csvTwin.id);
    return "matched-csv";
  }

  const c = classify({ description, amountCents: amount, accountId }, scope, rules);
  db.prepare(`
    INSERT INTO transactions (account_id, date, description, amount_cents, currency, scope, category, rule_id, needs_review, source, source_hash, external_ref)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'api:enablebanking', ?, ?)
  `).run(accountId, date, description, amount, t.transaction_amount.currency, c.scope,
    c.category, c.ruleId, c.needsReview ? 1 : 0, ref, ref);
  return "inserted";
}
