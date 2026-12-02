/**
 * Monthly budget for personal spending. Business costs aren't budgeted (they're deductible and tracked separately).
 * A category can be "every N months" (e.g. rent paid for 6 months at once): then it's compared over a rolling
 * N-month window, so one big payment doesn't make a single month look terrible.
 */
import { getDb } from "./db";
import { CATEGORY_BY_ID } from "./categories";

export interface Budget { category: string; monthly_cents: number; every_months: number }

/** A starting point based on Sep–Oct 2026, trimmed. You change it on the Budget page. */
const DEFAULTS: Budget[] = [
  { category: "housing", monthly_cents: 59000, every_months: 6 },
  { category: "dining", monthly_cents: 70000, every_months: 1 },
  { category: "groceries", monthly_cents: 35000, every_months: 1 },
  { category: "transport", monthly_cents: 65000, every_months: 1 },
  { category: "shopping", monthly_cents: 25000, every_months: 1 },
  { category: "holidays", monthly_cents: 25000, every_months: 12 },
  { category: "entertainment", monthly_cents: 10000, every_months: 1 },
  { category: "betting", monthly_cents: 5000, every_months: 1 },
  { category: "utilities", monthly_cents: 12000, every_months: 1 },
  { category: "health", monthly_cents: 5000, every_months: 1 },
  { category: "cash", monthly_cents: 10000, every_months: 1 },
  { category: "personal_fees", monthly_cents: 3000, every_months: 1 },
  { category: "other_personal", monthly_cents: 15000, every_months: 1 },
];

export function getBudgets(): Budget[] {
  const db = getDb();
  if ((db.prepare("SELECT COUNT(*) n FROM budgets").get() as { n: number }).n === 0) {
    const ins = db.prepare("INSERT OR IGNORE INTO budgets (category, monthly_cents, every_months) VALUES (?, ?, ?)");
    db.transaction(() => DEFAULTS.forEach((b) => ins.run(b.category, b.monthly_cents, b.every_months)))();
  }
  return db.prepare("SELECT * FROM budgets ORDER BY monthly_cents DESC").all() as Budget[];
}

const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

export interface BudgetRow {
  category: string;
  label: string;
  cap: number;        // for the window (monthly × N)
  spent: number;      // net of refunds and winnings in the window, never below 0
  pace: number;       // where spending "should" be by today
  window: number;     // months
}

/**
 * Status for a month. `fraction` = how much of the month has passed (1 for past months).
 * Spending is net per category: a Wolt refund or a betting win reduces it.
 */
export function budgetStatus(month: string, fraction: number) {
  const db = getDb();
  const budgets = getBudgets();
  const spentIn = db.prepare(`
    SELECT -COALESCE(SUM(amount_cents),0) s FROM transactions
    WHERE category = ? AND scope = 'personal' AND date >= ? AND date < ?
  `);
  // Plain date ranges, not substr(date, …), so SQLite can use the (category, date) index.
  const nextMonthStart = `${addMonths(month, 1)}-01`;
  const rows: BudgetRow[] = budgets.map((b) => {
    const n = Math.max(1, b.every_months);
    const spent = Math.max(0, (spentIn.get(b.category, `${addMonths(month, -(n - 1))}-01`, nextMonthStart) as { s: number }).s);
    const cap = b.monthly_cents * n;
    return { category: b.category, label: CATEGORY_BY_ID.get(b.category)?.label ?? b.category, cap, spent, pace: Math.round(b.monthly_cents * (n - 1 + fraction)), window: n };
  });
  const budgeted = budgets.map((b) => b.category);
  const other = Math.max(0, (db.prepare(`
    SELECT -COALESCE(SUM(amount_cents),0) s FROM transactions
    WHERE date >= ? AND date < ? AND amount_cents < 0 AND (scope = 'unknown' OR (scope = 'personal' AND category NOT IN (${budgeted.map(() => "?").join(",") || "''"})))
  `).get(`${month}-01`, nextMonthStart, ...budgeted) as { s: number }).s);

  // Headline: this month's share. Monthly categories count as spent this month; lump categories
  // (rent for 6 months) count their window spending divided by the window, so one payment is spread out.
  const monthBudget = budgets.reduce((s, b) => s + b.monthly_cents, 0);
  const monthSpent = rows.reduce((s, r) => s + (r.window === 1 ? r.spent : Math.round(r.spent / r.window)), 0) + other;
  return { rows, other, monthBudget, monthSpent, monthPace: Math.round(monthBudget * fraction) };
}

/**
 * What a typical month leaves you, from your own history:
 * income = (net − ΠΦΕ) of invoices issued in the last 6 full months (VAT is the state's, so it's left out),
 * taxes = average tax + ΕΦΚΑ paid per full month of bank data.
 */
export function monthlyPlan(currentMonth: string) {
  const db = getDb();
  const from = `${addMonths(currentMonth, -6)}-01`;
  const to = `${currentMonth}-01`;
  const inc = (db.prepare(`SELECT COALESCE(SUM(net_cents - withholding_cents),0) s FROM invoices WHERE status IN ('issued','paid') AND issue_date >= ? AND issue_date < ?`).get(from, to) as { s: number }).s;
  const first = (db.prepare("SELECT MIN(date) d FROM transactions").get() as { d: string | null }).d;
  // Full months only: from the month after the first transaction to the month before this one.
  const startM = first ? addMonths(first.slice(0, 7), first.slice(8, 10) === "01" ? 0 : 1) : currentMonth;
  const months = Math.max(0, (Number(currentMonth.slice(0, 4)) - Number(startM.slice(0, 4))) * 12 + Number(currentMonth.slice(5)) - Number(startM.slice(5)));
  const taxes = months
    ? Math.round((db.prepare(`SELECT -COALESCE(SUM(amount_cents),0) s FROM transactions WHERE category IN ('tax_payment','efka') AND date >= ? AND date < ?`).get(`${startM}-01`, `${currentMonth}-01`) as { s: number }).s / months)
    : 0;
  const budget = getBudgets().reduce((s, b) => s + b.monthly_cents, 0);
  const income = Math.round(inc / 6);
  return { income, taxes, budget, left: income - taxes - budget, taxMonths: months };
}
