/**
 * myDATA (AADE) — read-only.
 * We never send invoices from here: you keep issuing them in timologio. We only read back
 *   - RequestDocs              → documents other businesses issued TO your ΑΦΜ (your expenses, input VAT)
 *   - RequestTransmittedDocs   → documents you issued (timologio), to fill MARKs and catch unrecorded invoices
 * Credentials come from .env.local (MYDATA_USER_ID, MYDATA_SUBSCRIPTION_KEY, MYDATA_ENV=prod).
 */
import { XMLParser } from "fast-xml-parser";
import { getDb } from "./db";
import { parseAmount } from "./money";
import { matchInvoicePayments } from "./invoices";

const BASE = { prod: "https://mydatapi.aade.gr/myDATA", dev: "https://mydataapidev.aade.gr" } as const;

export function myDataConfigured(): boolean {
  return Boolean(process.env.MYDATA_USER_ID && process.env.MYDATA_SUBSCRIPTION_KEY);
}

export function myDataEnv(): "prod" | "dev" {
  return process.env.MYDATA_ENV === "prod" ? "prod" : "dev";
}

/** The shape we keep from one myDATA document. Amounts in cents. */
export interface MyDataDoc {
  mark: string;
  direction: "received" | "transmitted";
  issuerAfm: string;
  issuerName: string | null;
  counterpartAfm: string | null;
  counterpartName: string | null;
  issueDate: string; // YYYY-MM-DD
  series: string | null;
  number: string | null;
  invType: string;
  netCents: number;
  vatCents: number;
  withheldCents: number;
  grossCents: number;
}

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false, // keep "0012" and decimals as strings
  isArray: (name) => ["invoice", "cancelledInvoice", "invoiceDetails"].includes(name),
});

const cents = (v: unknown) => (v === undefined || v === null || v === "" ? 0 : (parseAmount(String(v)) ?? 0));
const str = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));

/** Parse one RequestDocs / RequestTransmittedDocs response page. Exported for tests. */
export function parseDocsXml(xml: string, direction: MyDataDoc["direction"]) {
  const root = parser.parse(xml).RequestedDoc ?? {};
  const invoices = (root.invoicesDoc?.invoice ?? []) as Record<string, any>[];
  const docs: MyDataDoc[] = invoices.map((inv) => {
    const h = inv.invoiceHeader ?? {};
    const s = inv.invoiceSummary ?? {};
    return {
      mark: String(inv.mark),
      direction,
      issuerAfm: String(inv.issuer?.vatNumber ?? ""),
      issuerName: str(inv.issuer?.name),
      counterpartAfm: str(inv.counterpart?.vatNumber),
      counterpartName: str(inv.counterpart?.name),
      issueDate: String(h.issueDate ?? "").slice(0, 10),
      series: str(h.series),
      number: str(h.aa),
      invType: String(h.invoiceType ?? ""),
      netCents: cents(s.totalNetValue),
      vatCents: cents(s.totalVatAmount),
      withheldCents: cents(s.totalWithheldAmount),
      grossCents: cents(s.totalGrossValue),
    };
  });
  const cancelled = ((root.cancelledInvoicesDoc?.cancelledInvoice ?? []) as Record<string, any>[]).map((c) => String(c.invoiceMark));
  const token = root.continuationToken;
  const next = token?.nextPartitionKey ? { nextPartitionKey: String(token.nextPartitionKey), nextRowKey: String(token.nextRowKey ?? "") } : null;
  return { docs, cancelled, next };
}

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

async function fetchAll(endpoint: "RequestDocs" | "RequestTransmittedDocs", from: string, to: string) {
  const direction = endpoint === "RequestDocs" ? "received" : "transmitted";
  const docs: MyDataDoc[] = [];
  const cancelled: string[] = [];
  let next: { nextPartitionKey: string; nextRowKey: string } | null = null;
  for (let page = 0; page < 50; page++) {
    const q = new URLSearchParams({ mark: "0", dateFrom: ddmmyyyy(from), dateTo: ddmmyyyy(to) });
    if (next) { q.set("nextPartitionKey", next.nextPartitionKey); q.set("nextRowKey", next.nextRowKey); }
    const res = await fetch(`${BASE[myDataEnv()]}/${endpoint}?${q}`, {
      headers: {
        "aade-user-id": process.env.MYDATA_USER_ID!,
        "Ocp-Apim-Subscription-Key": process.env.MYDATA_SUBSCRIPTION_KEY!,
      },
      // A stalled AADE API must fail the sync, not hang it.
      signal: AbortSignal.timeout(30_000),
    });
    const body = await res.text();
    if (!res.ok) throw new Error(`myDATA ${endpoint} ${res.status}: ${body.slice(0, 300)}`);
    const parsed = parseDocsXml(body, direction);
    docs.push(...parsed.docs);
    cancelled.push(...parsed.cancelled);
    next = parsed.next;
    if (!next) break;
  }
  return { docs, cancelled };
}

export interface MyDataSyncResult { received: number; transmitted: number; newDocs: number; marksFilled: number; cancelled: number }

/** Pull both directions for [from, to] and store them. Safe to repeat: rows are keyed by MARK. */
export async function syncMyData(from: string, to: string): Promise<MyDataSyncResult> {
  const db = getDb();
  const [rec, tra] = [await fetchAll("RequestDocs", from, to), await fetchAll("RequestTransmittedDocs", from, to)];
  const upsert = db.prepare(`
    INSERT INTO mydata_docs (mark, direction, issuer_afm, issuer_name, counterpart_afm, counterpart_name, issue_date, series, number, inv_type, net_cents, vat_cents, withheld_cents, gross_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(mark) DO UPDATE SET net_cents=excluded.net_cents, vat_cents=excluded.vat_cents, withheld_cents=excluded.withheld_cents, gross_cents=excluded.gross_cents,
      issuer_name=COALESCE(excluded.issuer_name, issuer_name), counterpart_name=COALESCE(excluded.counterpart_name, counterpart_name), fetched_at=datetime('now')
  `);
  let newDocs = 0;
  let marksFilled = 0;
  db.transaction(() => {
    for (const d of [...rec.docs, ...tra.docs]) {
      const existed = db.prepare("SELECT 1 FROM mydata_docs WHERE mark = ?").get(d.mark);
      upsert.run(d.mark, d.direction, d.issuerAfm, d.issuerName, d.counterpartAfm, d.counterpartName, d.issueDate, d.series, d.number,
        d.invType, d.netCents, d.vatCents, d.withheldCents, d.grossCents);
      if (!existed) newDocs++;
    }
    const cancel = db.prepare("UPDATE mydata_docs SET cancelled = 1 WHERE mark = ?");
    for (const m of [...rec.cancelled, ...tra.cancelled]) cancel.run(m);
    marksFilled = linkTransmittedToInvoices();
    importTransmittedAsInvoices();
  })();
  matchReceivedToPayments();
  matchInvoicePayments();
  return { received: rec.docs.length, transmitted: tra.docs.length, newDocs, marksFilled, cancelled: rec.cancelled.length + tra.cancelled.length };
}

/**
 * Invoices you issued in timologio to a known client (by ΑΦΜ) that the tracker doesn't have yet:
 * create them as issued, so payments match and the Invoices page is complete.
 * Period = month billed: the month before issue for bill_in_arrears clients, else the issue month.
 */
export function importTransmittedAsInvoices(): number {
  const db = getDb();
  const docs = db.prepare(`
    SELECT d.*, c.id client_id, c.bill_in_arrears, c.payment_terms_days, c.line_description
    FROM mydata_docs d JOIN clients c ON c.afm = d.counterpart_afm
    WHERE d.direction = 'transmitted' AND d.invoice_id IS NULL AND d.cancelled = 0 AND d.inv_type NOT LIKE '5.%'
  `).all() as { mark: string; issue_date: string; series: string | null; number: string | null; net_cents: number; vat_cents: number; withheld_cents: number;
    client_id: string; bill_in_arrears: number; payment_terms_days: number; line_description: string }[];
  const insert = db.prepare(`
    INSERT INTO invoices (client_id, period, issue_date, due_date, series, number, line_description, net_cents, vat_cents, withholding_cents, total_cents, payable_cents, status, mark, issued_at)
    VALUES (?, ?, ?, date(?, '+' || ? || ' days'), ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?)
  `);
  let n = 0;
  for (const d of docs) {
    const [y, m] = d.issue_date.split("-").map(Number);
    const period = d.bill_in_arrears ? new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7) : d.issue_date.slice(0, 7);
    const total = d.net_cents + d.vat_cents;
    const r = insert.run(d.client_id, period, d.issue_date, d.issue_date, d.payment_terms_days, d.series, d.number, d.line_description,
      d.net_cents, d.vat_cents, d.withheld_cents, total, total - d.withheld_cents, d.mark, d.issue_date);
    db.prepare("UPDATE mydata_docs SET invoice_id = ? WHERE mark = ?").run(r.lastInsertRowid, d.mark);
    n++;
  }
  return n;
}

/** Your timologio invoices ↔ the tracker's invoices: by MARK, else by number, else by client ΑΦΜ + net + issue month. */
export function linkTransmittedToInvoices(): number {
  const db = getDb();
  let filled = 0;
  const docs = db.prepare("SELECT * FROM mydata_docs WHERE direction='transmitted' AND invoice_id IS NULL AND cancelled = 0").all() as {
    mark: string; number: string | null; counterpart_afm: string | null; net_cents: number; issue_date: string;
  }[];
  for (const d of docs) {
    const inv = (db.prepare("SELECT i.id, i.mark FROM invoices i WHERE i.mark = ?").get(d.mark) ??
      db.prepare(`SELECT i.id, i.mark FROM invoices i JOIN clients c ON c.id = i.client_id
                  WHERE c.afm = ? AND (i.number = ? OR (i.net_cents = ? AND substr(i.issue_date,1,7) = substr(?,1,7))) AND i.status != 'cancelled'`)
        .get(d.counterpart_afm, d.number, d.net_cents, d.issue_date)) as { id: number; mark: string | null } | undefined;
    if (!inv) continue;
    db.prepare("UPDATE mydata_docs SET invoice_id = ? WHERE mark = ?").run(inv.id, d.mark);
    if (!inv.mark) {
      db.prepare("UPDATE invoices SET mark = ?, number = COALESCE(number, ?), status = CASE WHEN status='draft' THEN 'issued' ELSE status END, issued_at = COALESCE(issued_at, ?) WHERE id = ?")
        .run(d.mark, d.number, d.issue_date, inv.id);
      filled++;
    }
  }
  return filled;
}

/**
 * A vendor invoice ↔ the card or bank payment for it: same amount, paid 5 days before to 35 days after
 * (leases are billed a month ahead). Transfers, €0 card checks and amounts under 10 € are never matched:
 * too many coincidences.
 */
export function matchReceivedToPayments(): number {
  const db = getDb();
  let n = 0;
  const docs = db.prepare("SELECT mark, gross_cents, withheld_cents, issue_date FROM mydata_docs WHERE direction='received' AND transaction_id IS NULL AND cancelled = 0 AND gross_cents - withheld_cents >= 1000").all() as {
    mark: string; gross_cents: number; withheld_cents: number; issue_date: string;
  }[];
  for (const d of docs) {
    const tx = db.prepare(`
      SELECT id FROM transactions WHERE amount_cents = ? AND scope != 'transfer' AND date BETWEEN date(?, '-5 days') AND date(?, '+35 days')
        AND id NOT IN (SELECT transaction_id FROM mydata_docs WHERE transaction_id IS NOT NULL)
      ORDER BY abs(julianday(date) - julianday(?)) LIMIT 1
    `).get(-(d.gross_cents - d.withheld_cents), d.issue_date, d.issue_date, d.issue_date) as { id: number } | undefined;
    if (!tx) continue;
    db.prepare("UPDATE mydata_docs SET transaction_id = ? WHERE mark = ?").run(tx.id, d.mark);
    n++;
  }
  return n;
}

/** Greek labels for the invoice types you'll actually meet. */
export const INV_TYPE_LABEL: Record<string, string> = {
  "1.1": "Τιμολόγιο Πώλησης",
  "1.6": "Συμπληρωματικό Παραστατικό",
  "2.1": "Τιμολόγιο Παροχής Υπηρεσιών",
  "2.2": "Τιμολόγιο Παροχής / Ενδοκοινοτική",
  "2.3": "Τιμολόγιο Παροχής / Τρίτες Χώρες",
  "5.1": "Πιστωτικό Τιμολόγιο",
  "5.2": "Πιστωτικό Τιμολόγιο (μη συσχετιζόμενο)",
  "11.1": "Απόδειξη Λιανικής Πώλησης",
  "11.2": "Απόδειξη Παροχής Υπηρεσιών",
  "13.1": "Έξοδα (λήπτης)",
  "13.30": "Παραστατικά Οντότητας (ΔΕΚΟ κ.λπ.)",
};

/** Credit notes reduce totals. */
export const isCredit = (invType: string) => invType.startsWith("5.");
