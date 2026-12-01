/** Personal E1 receipt planning, separate from business expense/VAT deductibility. */
export const TAX_RULE_SOURCE = "https://minfin.gov.gr/forologiki-politiki/forologikos-odigos/forologia-eisodimatos/";
export const TAX_RULE_REVIEWED = "2026-11-11";
export type ReceiptRegime = "standard" | "reduced" | "exempt";
export interface TaxPlan {
  year: number;
  income_cents: number;
  receipts_cents: number;
  receipts_as_of: string;
  regime: ReceiptRegime;
  seized_account: number;
  source_note: string;
  updated_at?: string;
}

export function athensDate(now = new Date()): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Strict form parsing: no silently truncated decimals, negatives or ambiguous separators. */
export function parsePlan(form: FormData, today = athensDate()): TaxPlan {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const year = Number(value("year"));
  if (!/^\d{4}$/.test(value("year")) || year < 2020 || year > 2100) throw new Error("Choose a tax year between 2020 and 2100.");
  const money = (key: string) => {
    const raw = value(key);
    if (!/^\d{1,9}([.,]\d{1,2})?$/.test(raw)) throw new Error("Enter non-negative euro amounts with up to two decimals and no thousands separators.");
    return Math.round(Number(raw.replace(",", ".")) * 100);
  };
  const date = value("receipts_as_of");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date.slice(0, 4) !== String(year) || date > today) {
    throw new Error("The receipts date must be a real date in the selected tax year, no later than today.");
  }
  const regime = value("regime");
  if (!["standard", "reduced", "exempt"].includes(regime)) throw new Error("Choose a receipt rule.");
  const note = value("source_note");
  if (!note || note.length > 500) throw new Error("Add a source or accountant note (up to 500 characters).");
  return { year, income_cents: money("income"), receipts_cents: money("receipts"), receipts_as_of: date,
    regime: regime as ReceiptRegime, seized_account: value("seized_account") === "1" ? 1 : 0, source_note: note };
}

export function receiptPosition(plan: TaxPlan, today = athensDate()) {
  const rate = plan.regime === "exempt" ? 0 : plan.regime === "reduced" ? 0.2 : 0.3;
  const cap = plan.seized_account ? 500_000 : 2_000_000;
  const target = Math.min(Math.round(plan.income_cents * rate), cap);
  const gap = Math.max(0, target - plan.receipts_cents);
  const surplus = Math.max(0, plan.receipts_cents - target);
  const start = Date.parse(`${plan.year}-01-01`);
  const end = Date.parse(`${plan.year + 1}-01-01`);
  // Include today: qualifying payments can still be made on 31 December.
  const daysLeft = Math.max(0, Math.round((end - Math.max(start, Date.parse(today))) / 86_400_000));
  const ageDays = Math.max(0, Math.round((Date.parse(today) - Date.parse(plan.receipts_as_of)) / 86_400_000));
  return { rate, target, gap, surplus, extraTax: Math.round(gap * 0.22), daysLeft, ageDays,
    perDay: daysLeft > 0 ? Math.ceil(gap / daysLeft) : null,
    coverage: target > 0 ? Math.min(100, plan.receipts_cents / target * 100) : 100,
    ended: today > `${plan.year}-12-31`, rulesReviewed: plan.year === 2025 || plan.year === 2026 };
}
