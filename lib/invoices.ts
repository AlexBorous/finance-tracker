import { getDb } from "./db";
import { toCents } from "./money";

export interface Client {
  id: string; name: string; afm: string; doy: string | null; address: string | null; email: string | null;
  line_description: string; monthly_net_cents: number; vat_rate: number; withholding_rate: number;
  issue_day: number; payment_terms_days: number; active: number;
  item_code: string | null; remarks_template: string | null; withholding_label: string | null;
  bill_in_arrears: number; amount_varies: number; net_schedule: string | null; hourly_rate_cents: number | null;
}

export interface Invoice {
  id: number; client_id: string; period: string; issue_date: string; due_date: string;
  series: string | null; number: string | null; line_description: string;
  net_cents: number; vat_cents: number; withholding_cents: number; total_cents: number; payable_cents: number;
  status: "draft" | "issued" | "paid" | "cancelled"; mark: string | null; issued_at: string | null; paid_at: string | null;
  remarks: string | null; hours: number | null;
}

/** ΠΦΕ 20% is withheld by business clients on freelancer fees above 300€ (net). Confirm per client. */
const WITHHOLDING_THRESHOLD_CENTS = 300_00;

export function computeAmounts(netCents: number, vatRate: number, withholdingRate: number) {
  const vat = Math.round(netCents * vatRate);
  const withholding = netCents > WITHHOLDING_THRESHOLD_CENTS ? Math.round(netCents * withholdingRate) : 0;
  const total = netCents + vat;
  return { net: netCents, vat, withholding, total, payable: total - withholding };
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Issue date for a billed period: client's issue_day (clamped to month end), in the same month,
 * or in the following month when the client is billed in arrears (September's work invoiced in October).
 */
export function issueDateFor(period: string, issueDay: number, inArrears = false): string {
  const [y, m0] = period.split("-").map(Number);
  const m = inArrears ? m0 + 1 : m0; // Date.UTC rolls month 13 into January
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return isoDate(new Date(Date.UTC(y, m - 1, Math.min(issueDay, last))));
}

/** The month whose work is billed today (previous month for clients billed in arrears). */
export function currentBillingPeriod(inArrears: boolean, today = new Date()): string {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (inArrears ? 1 : 0), 1));
  return d.toISOString().slice(0, 7);
}

export function renderRemarks(template: string | null, period: string): string | null {
  if (!template) return null;
  return template.replaceAll("{period_gen}", periodLabelGenitive(period)).replaceAll("{period}", periodLabel(period));
}

/**
 * Create drafts for every active client for the given period (YYYY-MM). Existing ones are left alone.
 * Without a period, each client gets the month it is billed for today (last month when billed in arrears).
 */
export function draftInvoicesForPeriod(period?: string): Invoice[] {
  if (period !== undefined && !/^\d{4}-\d{2}$/.test(period)) throw new Error(`Bad period "${period}", expected YYYY-MM`);
  const db = getDb();
  const clients = db.prepare("SELECT * FROM clients WHERE active = 1").all() as Client[];
  const insert = db.prepare(`
    INSERT OR IGNORE INTO invoices
      (client_id, period, issue_date, due_date, line_description, net_cents, vat_cents, withholding_cents, total_cents, payable_cents, remarks)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const created: Invoice[] = [];
  const exists = db.prepare("SELECT 1 FROM invoices WHERE client_id = ? AND period = ? AND status != 'cancelled'");
  for (const c of clients) {
    const p = period ?? currentBillingPeriod(Boolean(c.bill_in_arrears));
    if (exists.get(c.id, p)) continue; // already drafted or issued for this period
    const issue = issueDateFor(p, c.issue_day, Boolean(c.bill_in_arrears));
    const due = new Date(issue + "T00:00:00Z");
    due.setUTCDate(due.getUTCDate() + c.payment_terms_days);
    const scheduled = c.net_schedule ? (JSON.parse(c.net_schedule) as Record<string, number>)[p] : undefined;
    let net = scheduled !== undefined ? toCents(scheduled) : c.monthly_net_cents;
    if (scheduled === undefined && c.amount_varies) {
      const last = db.prepare("SELECT net_cents FROM invoices WHERE client_id = ? AND status != 'cancelled' AND period < ? ORDER BY period DESC LIMIT 1").get(c.id, p) as { net_cents: number } | undefined;
      if (last) net = last.net_cents;
    }
    const a = computeAmounts(net, c.vat_rate, c.withholding_rate);
    // With a remarks line the period lives there; otherwise append it to the description.
    const desc = c.remarks_template ? c.line_description : `${c.line_description} — ${periodLabel(p)}`;
    const info = insert.run(c.id, p, issue, isoDate(due), desc, a.net, a.vat, a.withholding, a.total, a.payable, renderRemarks(c.remarks_template, p));
    if (info.changes) created.push(db.prepare("SELECT * FROM invoices WHERE id = ?").get(info.lastInsertRowid) as Invoice);
  }
  return created;
}

/**
 * Saves your checks on a draft: description, issue date (due date follows the client's terms) and the amount.
 * Hourly clients give hours and the net is hours × rate; others give the net directly.
 * Throws a readable error and changes nothing when an input is wrong.
 */
export function updateDraft(id: number, input: { lineDescription: string; issueDate: string; net?: string; hours?: string }): void {
  const db = getDb();
  const inv = db.prepare(`SELECT c.vat_rate, c.withholding_rate, c.payment_terms_days, c.hourly_rate_cents FROM invoices i
    JOIN clients c ON c.id = i.client_id WHERE i.id = ? AND i.status = 'draft'`).get(id) as
    { vat_rate: number; withholding_rate: number; payment_terms_days: number; hourly_rate_cents: number | null } | undefined;
  if (!inv) throw new Error("Only drafts can be changed.");
  if (!input.lineDescription.trim()) throw new Error("The description can't be empty.");
  // Date.parse accepts impossible days such as 2026-02-30, so check the date round-trips.
  const parsedIssue = new Date(`${input.issueDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.issueDate) || Number.isNaN(parsedIssue.getTime()) || isoDate(parsedIssue) !== input.issueDate)
    throw new Error("Choose a real issue date.");
  const number = (raw: string | undefined, label: string) => {
    const value = Number(String(raw ?? "").trim().replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) throw new Error(`Enter the ${label} as a positive number.`);
    return value;
  };
  const hours = inv.hourly_rate_cents ? number(input.hours, "hours") : null;
  const net = hours !== null ? Math.round(hours * inv.hourly_rate_cents!) : Math.round(number(input.net, "net amount") * 100);
  const a = computeAmounts(net, inv.vat_rate, inv.withholding_rate);
  db.prepare(`UPDATE invoices SET net_cents=?, vat_cents=?, withholding_cents=?, total_cents=?, payable_cents=?, line_description=?, hours=?,
    issue_date=?, due_date=date(?, '+' || ? || ' days') WHERE id=?`)
    .run(a.net, a.vat, a.withholding, a.total, a.payable, input.lineDescription.trim(), hours, input.issueDate, input.issueDate, inv.payment_terms_days, id);
}

/**
 * Puts an issued invoice back to draft (for example when the wrong MARK was recorded):
 * clears MARK, number and issue time, and restores the client's usual issue and due dates.
 * Paid invoices stay as they are.
 */
export function reopenInvoice(id: number): boolean {
  const db = getDb();
  const inv = db.prepare(`SELECT i.period, c.issue_day, c.payment_terms_days, c.bill_in_arrears FROM invoices i JOIN clients c ON c.id = i.client_id
    WHERE i.id = ? AND i.status = 'issued'`).get(id) as { period: string; issue_day: number; payment_terms_days: number; bill_in_arrears: number } | undefined;
  if (!inv) return false;
  const issue = issueDateFor(inv.period, inv.issue_day, Boolean(inv.bill_in_arrears));
  db.transaction(() => {
    db.prepare(`UPDATE invoices SET status = 'draft', mark = NULL, number = NULL, issued_at = NULL, issue_date = ?, due_date = date(?, '+' || ? || ' days')
      WHERE id = ?`).run(issue, issue, inv.payment_terms_days, id);
    db.prepare("UPDATE mydata_docs SET invoice_id = NULL WHERE invoice_id = ?").run(id);
  })();
  return true;
}

const MONTHS_EL = ["Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος", "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος"];
const MONTHS_EL_GEN = ["Ιανουαρίου", "Φεβρουαρίου", "Μαρτίου", "Απριλίου", "Μαΐου", "Ιουνίου", "Ιουλίου", "Αυγούστου", "Σεπτεμβρίου", "Οκτωβρίου", "Νοεμβρίου", "Δεκεμβρίου"];
export function periodLabelGenitive(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS_EL_GEN[m - 1]} ${y}`;
}

/** "ΑΛΦΑ ΒΗΤΑ ΣΥΜΒΟΥΛΟΙ ... ΑΕ" → "ΑΛΦΑ ΒΗΤΑ", "ACME Ι.Κ.Ε." → "ACME": legal form dropped, first two words kept. */
export function clientShortName(name: string): string {
  const words = name.replace(/\s+(Ι\.?Κ\.?Ε\.?|Α\.?Ε\.?|Ε\.?Π\.?Ε\.?|Ο\.?Ε\.?|Ε\.?Ε\.?|ΑΕ|ΙΚΕ|ΕΠΕ|ΟΕ|ΕΕ)$/u, "").trim().split(/\s+/);
  return words.slice(0, 2).join(" ");
}

export function periodLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS_EL[m - 1]} ${y}`;
}

/**
 * Link incoming bank payments to issued invoices.
 * Exact match on the payable amount (after withholding) within 90 days of issue.
 * A payment equal to the full total (no withholding) is linked but flagged: the client
 * may not have withheld, which changes your tax credit.
 */
export function matchInvoicePayments(): number {
  const db = getDb();
  const open = db.prepare("SELECT * FROM invoices WHERE status = 'issued'").all() as Invoice[];
  const findTx = db.prepare(`
    SELECT id, date, amount_cents FROM transactions
    WHERE invoice_id IS NULL AND amount_cents = ? AND date BETWEEN date(?, '-5 days') AND date(?, '+90 days')
    ORDER BY date LIMIT 2
  `);
  const link = db.prepare(`
    UPDATE transactions SET revision=revision+1, invoice_id = ?, scope = 'business', category = 'client_income',
      rule_id = 'invoice-match', needs_review = ?, note = COALESCE(NULLIF(note,'') || char(10),'') || ? WHERE id = ?
  `);
  const markPaid = db.prepare("UPDATE invoices SET status = 'paid', paid_at = ? WHERE id = ?");
  let matched = 0;
  db.transaction(() => {
    for (const inv of open) {
      for (const [amount, review, note] of [
        [inv.payable_cents, 0, null],
        [inv.total_cents, 1, "Paid in full with no withholding — check whether the client withheld ΠΦΕ."],
      ] as const) {
        if (amount === inv.payable_cents && review === 1) continue;
        const hits = findTx.all(amount, inv.issue_date, inv.issue_date) as { id: number; date: string }[];
        if (hits.length === 1) {
          link.run(inv.id, review, note, hits[0].id);
          markPaid.run(hits[0].date, inv.id);
          matched++;
          break;
        }
      }
    }
  })();
  return matched;
}
