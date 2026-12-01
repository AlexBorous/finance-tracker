import { getDb } from "./db";
import { athensDate, type TaxPlan } from "./tax-plan";

export function getTaxPlan(year: number): TaxPlan | undefined {
  return getDb().prepare("SELECT * FROM tax_plans WHERE year = ?").get(year) as TaxPlan | undefined;
}

export function saveTaxPlan(plan: TaxPlan) {
  getDb().prepare(`INSERT INTO tax_plans (year, income_cents, receipts_cents, receipts_as_of, regime, seized_account, source_note)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(year) DO UPDATE SET income_cents=excluded.income_cents, receipts_cents=excluded.receipts_cents,
      receipts_as_of=excluded.receipts_as_of, regime=excluded.regime, seized_account=excluded.seized_account,
      source_note=excluded.source_note, updated_at=datetime('now')`)
    .run(plan.year, plan.income_cents, plan.receipts_cents, plan.receipts_as_of, plan.regime, plan.seized_account, plan.source_note);
}

/** Never adds a linked invoice and its myDATA copy. Credit notes reduce withholding. */
export function withholdingFor(from: string, to: string): number {
  const db = getDb();
  const local = (db.prepare(`SELECT COALESCE(SUM(withholding_cents),0) n FROM invoices
    WHERE status IN ('issued','paid') AND issue_date BETWEEN ? AND ?`).get(from, to) as { n: number }).n;
  const extra = (db.prepare(`SELECT COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -withheld_cents ELSE withheld_cents END),0) n
    FROM mydata_docs WHERE direction='transmitted' AND cancelled=0 AND invoice_id IS NULL AND issue_date BETWEEN ? AND ?`).get(from, to) as { n: number }).n;
  return local + extra;
}

export function taxHealth(year: number, today = athensDate()) {
  const db = getDb();
  const from = `${year}-01-01`, to = `${year}-12-31` < today ? `${year}-12-31` : today;
  const review = db.prepare(`SELECT COUNT(*) count, COALESCE(SUM(CASE WHEN currency='EUR' THEN ABS(amount_cents) ELSE 0 END),0) cents,
    COALESCE(SUM(CASE WHEN currency!='EUR' THEN 1 ELSE 0 END),0) foreignCount FROM transactions
    WHERE date BETWEEN ? AND ? AND needs_review=1`).get(from, to) as { count: number; cents: number; foreignCount: number };
  const unpaid = db.prepare(`SELECT COUNT(*) count, COALESCE(SUM(payable_cents),0) cents,
    COALESCE(SUM(CASE WHEN due_date < ? THEN payable_cents ELSE 0 END),0) overdue
    FROM invoices WHERE status='issued' AND issue_date BETWEEN ? AND ?`).get(today, from, to) as { count: number; cents: number; overdue: number };
  const unclassified = db.prepare(`SELECT COUNT(*) count FROM mydata_docs d LEFT JOIN mydata_vendors v ON v.afm=d.issuer_afm
    WHERE d.direction='received' AND d.cancelled=0 AND d.issue_date BETWEEN ? AND ? AND (v.afm IS NULL OR v.category='other_business')`).get(from, to) as { count: number };
  const efka = (db.prepare(`SELECT COALESCE(-SUM(amount_cents),0) cents FROM transactions
    WHERE date BETWEEN ? AND ? AND currency='EUR' AND category='efka' AND scope='business'`).get(from, to) as { cents: number }).cents;
  const paymentEvidence = db.prepare(`SELECT COUNT(*) count, COALESCE(SUM(net_cents),0) cents FROM mydata_docs
    WHERE direction='received' AND cancelled=0 AND inv_type NOT LIKE '5.%' AND net_cents > 50000
    AND transaction_id IS NULL AND issue_date BETWEEN ? AND ?`).get(from, to) as { count: number; cents: number };
  const bankCoverage = db.prepare(`SELECT MIN(date) first, MAX(date) last, COUNT(*) count FROM transactions WHERE date BETWEEN ? AND ?`).get(from, to) as { first: string | null; last: string | null; count: number };
  return { review, unpaid, unclassified: unclassified.count, efka, paymentEvidence, bankCoverage, withheld: withholdingFor(from, to) };
}
