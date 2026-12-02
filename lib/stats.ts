/** Numbers for the overview. Everything in cents; transfers between your own accounts never count. */
import { getDb } from "./db";
import { CATEGORIES, CATEGORY_BY_ID } from "./categories";

/** Vendors you marked as personal (restaurants, supermarkets) are not deductible: leave their VAT out. */
const PERSONAL_IDS = CATEGORIES.filter((c) => c.scope !== "business").map((c) => `'${c.id}'`).join(",");
const DEDUCTIBLE = `issuer_afm NOT IN (SELECT afm FROM mydata_vendors WHERE category IN (${PERSONAL_IDS}) OR vat_treatment='blocked' OR (category IN ('vehicle_lease','vehicle_running') AND vat_treatment!='deductible'))`;

export interface MonthRow {
  month: string;          // YYYY-MM
  bizIn: number;          // business money in (client payments)
  bizOut: number;         // business expenses, positive number, excl. taxes & ΕΦΚΑ
  persOut: number;        // personal spending, positive
  persIn: number;         // personal money in (family, refunds, friends)
  taxes: number;          // taxes + ΕΦΚΑ paid, positive
  invoicedNet: number;    // net on invoices issued that month
  txCount: number;
}

export function monthsOfYear(year: string): MonthRow[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT substr(date,1,7) month,
      SUM(CASE WHEN scope='business' AND amount_cents > 0 THEN amount_cents ELSE 0 END) bizIn,
      -SUM(CASE WHEN scope='business' AND amount_cents < 0 AND COALESCE(category,'') NOT IN ('tax_payment','efka') THEN amount_cents ELSE 0 END) bizOut,
      -SUM(CASE WHEN scope IN ('personal','unknown') AND amount_cents < 0 THEN amount_cents ELSE 0 END) persOut,
      SUM(CASE WHEN scope IN ('personal','unknown') AND amount_cents > 0 THEN amount_cents ELSE 0 END) persIn,
      -SUM(CASE WHEN category IN ('tax_payment','efka') THEN amount_cents ELSE 0 END) taxes,
      COUNT(*) txCount
    FROM transactions WHERE date BETWEEN ? AND ? GROUP BY 1
  `).all(`${year}-01-01`, `${year}-12-31`) as Omit<MonthRow, "invoicedNet">[];
  const inv = db.prepare(`
    SELECT substr(issue_date,1,7) month, SUM(net_cents) net FROM invoices
    WHERE status IN ('issued','paid') AND issue_date BETWEEN ? AND ? GROUP BY 1
  `).all(`${year}-01-01`, `${year}-12-31`) as { month: string; net: number }[];
  // Invoices you issued in timologio that the tracker doesn't know about yet still count.
  const extra = db.prepare(`
    SELECT substr(issue_date,1,7) month, SUM(CASE WHEN inv_type LIKE '5.%' THEN -net_cents ELSE net_cents END) net FROM mydata_docs
    WHERE direction='transmitted' AND cancelled = 0 AND invoice_id IS NULL AND issue_date BETWEEN ? AND ? GROUP BY 1
  `).all(`${year}-01-01`, `${year}-12-31`) as { month: string; net: number }[];
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    const r = rows.find((x) => x.month === month);
    const invoicedNet = (inv.find((x) => x.month === month)?.net ?? 0) + (extra.find((x) => x.month === month)?.net ?? 0);
    return { month, bizIn: 0, bizOut: 0, persOut: 0, persIn: 0, taxes: 0, txCount: 0, ...r, invoicedNet };
  });
}

export interface CategoryTotal { id: string; label: string; scope: string; cents: number }

/** Where the money went in a date range (spending only, positive cents, biggest first). */
export function spendingByCategory(from: string, to: string): CategoryTotal[] {
  const rows = getDb().prepare(`
    SELECT COALESCE(category,'uncategorised') id, scope, -SUM(amount_cents) cents FROM transactions
    WHERE date BETWEEN ? AND ? AND amount_cents < 0 AND scope IN ('personal','business','unknown')
      AND COALESCE(category,'') NOT IN ('tax_payment','efka')
    GROUP BY 1, 2 HAVING cents > 0 ORDER BY cents DESC
  `).all(from, to) as { id: string; scope: string; cents: number }[];
  return rows.map((r) => ({ ...r, label: CATEGORY_BY_ID.get(r.id)?.label ?? "Not sorted yet" }));
}

/** First and last day we hold bank data for. */
export function coverage(): { first: string | null; last: string | null } {
  return getDb().prepare("SELECT (SELECT MIN(date) FROM transactions) first, (SELECT MAX(date) FROM transactions) last").get() as { first: string | null; last: string | null };
}

/** VAT for one period: charged on your invoices (by issue date) minus input VAT on vendor invoices from myDATA. */
export function vatFor(from: string, to: string) {
  const db = getDb();
  const out = (db.prepare(`SELECT COALESCE(SUM(vat_cents),0) s FROM invoices WHERE status IN ('issued','paid') AND issue_date BETWEEN ? AND ?`).get(from, to) as { s: number }).s
    + (db.prepare(`SELECT COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -vat_cents ELSE vat_cents END),0) s FROM mydata_docs WHERE direction='transmitted' AND cancelled=0 AND invoice_id IS NULL AND issue_date BETWEEN ? AND ?`).get(from, to) as { s: number }).s;
  const input = (db.prepare(`SELECT COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -vat_cents ELSE vat_cents END),0) s FROM mydata_docs WHERE direction='received' AND cancelled=0 AND ${DEDUCTIBLE} AND issue_date BETWEEN ? AND ?`).get(from, to) as { s: number }).s;
  return { out, input, due: out - input };
}

export interface MyDataMonth { count: number; net: number; vat: number; gross: number }
export function myDataReceived(from: string, to: string): MyDataMonth {
  return getDb().prepare(`
    SELECT COUNT(*) count,
      COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -net_cents ELSE net_cents END),0) net,
      COALESCE(SUM(CASE WHEN ${DEDUCTIBLE} THEN (CASE WHEN inv_type LIKE '5.%' THEN -vat_cents ELSE vat_cents END) ELSE 0 END),0) vat,
      COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -gross_cents ELSE gross_cents END),0) gross
    FROM mydata_docs WHERE direction='received' AND cancelled=0 AND issue_date BETWEEN ? AND ?
  `).get(from, to) as MyDataMonth;
}

export const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** Purchase value is recorded in full here; equipment tax depreciation is a separate calculation. */
export function businessPurchaseHighlights(from: string, to: string) {
  return getDb().prepare(`SELECT v.category, COUNT(*) count,
    SUM((CASE WHEN d.inv_type LIKE '5.%' THEN -1 ELSE 1 END) * (d.net_cents+d.vat_cents)) gross,
    SUM((CASE WHEN d.inv_type LIKE '5.%' THEN -1 ELSE 1 END) * d.vat_cents) vat
    FROM mydata_docs d JOIN mydata_vendors v ON v.afm=d.issuer_afm
    WHERE d.direction='received' AND d.cancelled=0 AND d.issue_date BETWEEN ? AND ?
      AND v.category IN ('vehicle_lease','vehicle_running','hardware') GROUP BY v.category`).all(from,to) as {category:string;count:number;gross:number;vat:number}[];
}
