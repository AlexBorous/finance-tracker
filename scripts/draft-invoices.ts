/**
 * Draft this month's invoices (or a given period).
 *   pnpm invoices:draft            → each client's month being billed now
 *   pnpm invoices:draft 2026-11
 */
import { draftInvoicesForPeriod, periodLabel } from "../lib/invoices";
import { getDb } from "../lib/db";
import { formatCents } from "../lib/money";

const db = getDb();
// Default: each client's own billing month (last month for clients billed in arrears).
const period = process.argv[2];
const created = draftInvoicesForPeriod(period);
if (!created.length) console.log(`No new drafts${period ? ` for ${periodLabel(period)}` : ""}, they already exist.`);
for (const inv of created) {
  const c = db.prepare("SELECT name FROM clients WHERE id = ?").get(inv.client_id) as { name: string };
  console.log(`Draft #${inv.id} ${c.name} (${periodLabel(inv.period)}): total ${formatCents(inv.total_cents)}, expect ${formatCents(inv.payable_cents)} in the bank, issue on ${inv.issue_date}`);
}
