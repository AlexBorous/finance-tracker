/**
 * Record an invoice that was already issued in timologio (backfill, until the myDATA sync does it).
 *   pnpm invoice:record <client-id> <period YYYY-MM> <issue DD/MM/YYYY> <number> <MARK> <net e.g. 1300,00>
 */
import { getDb } from "../lib/db";
import { parseDate } from "../lib/importer";
import { parseAmount, formatCents } from "../lib/money";
import { computeAmounts, matchInvoicePayments, renderRemarks, type Client } from "../lib/invoices";

const [clientId, period, issueRaw, number, mark, netRaw] = process.argv.slice(2);
if (!netRaw) {
  console.error("Usage: pnpm invoice:record <client-id> <YYYY-MM> <DD/MM/YYYY> <number> <MARK> <net>");
  process.exit(1);
}
const db = getDb();
const c = db.prepare("SELECT * FROM clients WHERE id = ?").get(clientId) as Client | undefined;
if (!c) throw new Error(`Unknown client ${clientId}`);
const issue = parseDate(issueRaw);
const net = parseAmount(netRaw);
if (!issue || net === null || !/^\d{4}-\d{2}$/.test(period)) throw new Error("Bad date, period or amount");

const a = computeAmounts(net, c.vat_rate, c.withholding_rate);
const due = new Date(issue + "T00:00:00Z");
due.setUTCDate(due.getUTCDate() + c.payment_terms_days);

db.prepare(`
  INSERT INTO invoices (client_id, period, issue_date, due_date, number, line_description, net_cents, vat_cents,
    withholding_cents, total_cents, payable_cents, status, mark, issued_at, remarks)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?, ?)
  ON CONFLICT(client_id, period) DO UPDATE SET issue_date=excluded.issue_date, due_date=excluded.due_date,
    number=excluded.number, net_cents=excluded.net_cents, vat_cents=excluded.vat_cents,
    withholding_cents=excluded.withholding_cents, total_cents=excluded.total_cents, payable_cents=excluded.payable_cents,
    status=CASE WHEN invoices.status='paid' THEN 'paid' ELSE 'issued' END, mark=excluded.mark, issued_at=excluded.issued_at,
    remarks=excluded.remarks
`).run(clientId, period, issue, due.toISOString().slice(0, 10), number, c.line_description, a.net, a.vat, a.withholding,
  a.total, a.payable, mark, issue, renderRemarks(c.remarks_template, period));

const matched = matchInvoicePayments();
console.log(`Recorded #${number} (${period}) MARK ${mark}: total ${formatCents(a.total)}, withheld ${formatCents(a.withholding)}, payable ${formatCents(a.payable)}${matched ? `, ${matched} payment matched` : ""}`);
