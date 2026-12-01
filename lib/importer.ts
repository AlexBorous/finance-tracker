import crypto from "node:crypto";
import Papa from "papaparse";
import { getDb } from "./db";
import { parseAmount } from "./money";
import { classify, getRules } from "./rules";
import { matchInvoicePayments } from "./invoices";

/**
 * Column aliases for the exports we expect (lower-cased, accents stripped).
 * Tune these once real Eurobank/Revolut CSVs are in data/imports/.
 */
const ALIASES = {
  date: ["completed date", "date completed (utc)", "date completed", "ημερομηνια", "ημ/νια", "ημ/νια κινησης", "ημ/νια συναλλαγης", "ημερομηνια συναλλαγης", "ημ/νια αξιας", "ημερομηνια αξιας", "date", "transaction date", "value date"],
  description: ["description", "περιγραφη", "αιτιολογια", "περιγραφη συναλλαγης", "details", "reference", "payee"],
  amount: ["amount", "ποσο", "ποσο συναλλαγης", "total amount", "amount (eur)"],
  debit: ["χρεωση", "debit", "money out", "paid out"],
  credit: ["πιστωση", "credit", "money in", "paid in"],
  fee: ["fee", "προμηθεια"],
  currency: ["currency", "νομισμα", "payment currency"],
  state: ["state", "status", "κατασταση"],
  counterparty: ["payer", "beneficiary", "δικαιουχος", "αντισυμβαλλομενος", "counterparty"],
};

type Field = keyof typeof ALIASES;

function norm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^﻿/, "").trim().toLowerCase();
}

function mapHeaders(headers: string[]): Partial<Record<Field, string>> {
  const map: Partial<Record<Field, string>> = {};
  const normalized = headers.map((h) => [h, norm(h)] as const);
  for (const field of Object.keys(ALIASES) as Field[]) {
    for (const alias of ALIASES[field]) {
      const hit = normalized.find(([, n]) => n === alias);
      if (hit) { map[field] = hit[0]; break; }
    }
  }
  return map;
}

/** Accepts DD/MM/YYYY, DD.MM.YYYY, DD-MM-YYYY, YYYY-MM-DD[ HH:mm[:ss]]. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

export interface ImportResult {
  file: string;
  accountId: string;
  rows: number;
  inserted: number;
  duplicates: number;
  skipped: { row: number; reason: string }[];
  needsReview: number;
  invoicesMatched: number;
  headerMap: Partial<Record<Field, string>>;
}

export function importCsv(csvText: string, accountId: string, fileName: string): ImportResult {
  const db = getDb();
  const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(accountId) as
    | { id: string; scope: "personal" | "business"; currency: string }
    | undefined;
  if (!account) throw new Error(`Unknown account "${accountId}". Add it in config/accounts.json and run pnpm db:init.`);

  // Greek bank exports are often ';'-separated; let Papa detect it.
  const parsed = Papa.parse<Record<string, string>>(csvText.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: true,
    delimitersToGuess: [",", ";", "\t", "|"],
  });
  const headers = parsed.meta.fields ?? [];
  const map = mapHeaders(headers);
  if (!map.date || !map.description || !(map.amount || map.debit || map.credit)) {
    throw new Error(
      `Could not recognise the columns in ${fileName}. Found: ${headers.join(" | ")}. ` +
        `Add the right names to ALIASES in lib/importer.ts.`,
    );
  }

  const rules = getRules();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO transactions
      (account_id, date, description, amount_cents, currency, scope, category, rule_id, needs_review, source, source_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const result: ImportResult = {
    file: fileName, accountId, rows: parsed.data.length, inserted: 0, duplicates: 0,
    skipped: [], needsReview: 0, invoicesMatched: 0, headerMap: map,
  };
  const seen = new Map<string, number>();
  // Rows the live bank feed already brought in: a CSV row matching one (same account and amount,
  // date within 3 days) is the same movement. Each API row absorbs at most one CSV row.
  const apiTwin = db.prepare(`
    SELECT id FROM transactions WHERE account_id = ? AND amount_cents = ? AND source LIKE 'api:%'
      AND date BETWEEN date(?, '-3 days') AND date(?, '+3 days')
  `);
  const claimed = new Set<number>();

  db.transaction(() => {
    parsed.data.forEach((row, i) => {
      const rowNo = i + 2; // header is row 1
      const state = map.state ? norm(row[map.state] ?? "") : "";
      if (state && !["completed", "ολοκληρωθηκε", "εκτελεστηκε", ""].includes(state)) {
        result.skipped.push({ row: rowNo, reason: `state "${row[map.state!]}"` });
        return;
      }
      const date = parseDate(row[map.date!] ?? "");
      if (!date) { result.skipped.push({ row: rowNo, reason: "no date" }); return; }

      let amount: number | null = null;
      if (map.amount) amount = parseAmount(row[map.amount]);
      if (amount === null && (map.debit || map.credit)) {
        const debit = map.debit ? parseAmount(row[map.debit]) ?? 0 : 0;
        const credit = map.credit ? parseAmount(row[map.credit]) ?? 0 : 0;
        amount = credit - Math.abs(debit);
      }
      if (amount === null) { result.skipped.push({ row: rowNo, reason: "no amount" }); return; }
      // Revolut lists the fee separately; the account balance moves by amount - fee.
      const fee = map.fee ? parseAmount(row[map.fee]) ?? 0 : 0;
      amount -= Math.abs(fee);

      const counterparty = map.counterparty ? (row[map.counterparty] ?? "").trim() : "";
      const description = [row[map.description!]?.trim(), counterparty].filter(Boolean).join(" · ");
      const currency = (map.currency ? row[map.currency] : "")?.trim() || account.currency;

      const key = `${accountId}|${date}|${amount}|${description}`;
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      const hash = crypto.createHash("sha256").update(`${key}|${n}`).digest("hex");

      if (db.prepare("SELECT 1 FROM transactions WHERE source_hash = ?").get(hash)) { result.duplicates++; return; }
      const twin = (apiTwin.all(accountId, amount, date, date) as { id: number }[]).find((t) => !claimed.has(t.id));
      if (twin) { claimed.add(twin.id); result.duplicates++; return; }

      const c = classify({ description, amountCents: amount, accountId }, account.scope, rules);
      const scope = c.scope; // unknown stays unknown until a rule or you decide

      const info = insert.run(accountId, date, description, amount, currency, scope, c.category, c.ruleId,
        c.needsReview ? 1 : 0, `csv:${fileName}`, hash);
      if (info.changes) {
        result.inserted++;
        if (c.needsReview) result.needsReview++;
      } else {
        result.duplicates++;
      }
    });
  })();

  result.invoicesMatched = matchInvoicePayments();
  return result;
}
