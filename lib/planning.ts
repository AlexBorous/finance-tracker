import { getDb } from "./db";
import { getPreference, savePreference } from "./preferences";
import { athensDate } from "./tax-plan";
import { prettyDescription } from "./merchant";
import { taxForecast } from "./forecast";

export function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^20\d\d-\d\d-\d\d$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function cents(value: unknown, nullable = false): number | null {
  if (nullable && value === null) return null;
  if (
    !Number.isSafeInteger(value) ||
    Number(value) < 0 ||
    Number(value) > 100_000_000_00
  )
    throw new Error("Enter a non-negative amount in cents.");
  return value as number;
}
export function dayAfter(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function nextMonth(date: string, months = 1) {
  const d = new Date(date + "T12:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const end = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, end));
  return d.toISOString().slice(0, 10);
}
export interface CashInputs {
  taxReserveCents: number | null;
  bufferCents: number;
  note: string;
}
export function cashInputs() {
  return getPreference<CashInputs>("cash-plan", {
    taxReserveCents: null,
    bufferCents: 0,
    note: "",
  });
}
export function saveCashInputs(input: CashInputs) {
  cents(input.taxReserveCents, true);
  cents(input.bufferCents);
  if (typeof input.note !== "string" || input.note.length > 500)
    throw new Error("Source note is too long.");
  savePreference("cash-plan", {
    taxReserveCents: input.taxReserveCents,
    bufferCents: input.bufferCents,
    note: input.note,
  });
}
export interface Recurring {
  id: string;
  accountId: string;
  merchant: string;
  name: string;
  amountCents: number;
  nextDue: string;
  intervalMonths: number;
  active: number;
}
export interface Suggestion {
  accountId: string;
  merchant: string;
  name: string;
  amountCents: number;
  nextDue: string;
  intervalMonths: number;
  occurrences: number;
}
export function merchantIdentity(description: string) {
  return prettyDescription(description)
    .title.normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("el")
    .replace(/\d+/g, "#")
    .replace(/[^\p{L}#]+/gu, " ")
    .trim();
}
export function recurringPayments() {
  return getDb()
    .prepare(
      "SELECT id,account_id AS accountId,merchant,name,amount_cents AS amountCents,next_due AS nextDue,interval_months AS intervalMonths,active FROM recurring_payments ORDER BY next_due,name",
    )
    .all() as Recurring[];
}
export function recurringSuggestions(today = athensDate()): Suggestion[] {
  const rows = getDb()
    .prepare(
      "SELECT account_id,description,date,amount_cents FROM transactions WHERE currency='EUR' AND amount_cents<0 AND scope!='transfer' AND date BETWEEN ? AND ? ORDER BY date,id",
    )
    .all(dayAfter(today, -400), today) as {
    account_id: string;
    description: string;
    date: string;
    amount_cents: number;
  }[];
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const merchant = merchantIdentity(row.description);
    if (merchant.length < 3) continue;
    const key = row.account_id + "|" + merchant;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const known = new Set(
    recurringPayments().map((r) => r.accountId + "|" + r.merchant),
  );
  const result: Suggestion[] = [];
  for (const [key, all] of groups) {
    if (known.has(key)) continue;
    const unique = all.filter((r, i) => i === 0 || r.date !== all[i - 1].date);
    if (unique.length < 3) continue;
    const recent = unique.slice(-6),
      last = recent.at(-1)!;
    if (last.date < dayAfter(today, -100)) continue;
    const gaps = recent
      .slice(1)
      .map((r, i) =>
        Math.round(
          (Date.parse(r.date) - Date.parse(recent[i].date)) / 86400000,
        ),
      );
    const interval = gaps.every((g) => g >= 25 && g <= 35)
      ? 1
      : gaps.every((g) => g >= 80 && g <= 100)
        ? 3
        : 0;
    if (!interval) continue;
    const amounts = recent.map((r) => -r.amount_cents),
      min = Math.min(...amounts),
      max = Math.max(...amounts);
    if (max > min * 1.5) continue;
    result.push({
      accountId: last.account_id,
      merchant: merchantIdentity(last.description),
      name: prettyDescription(last.description).title,
      amountCents: -last.amount_cents,
      nextDue: nextMonth(last.date, interval),
      intervalMonths: interval,
      occurrences: unique.length,
    });
  }
  return result.slice(0, 50);
}
export function saveRecurring(
  input: Omit<Recurring, "active"> & { active?: number },
) {
  if (
    !input.id ||
    input.id.length > 80 ||
    typeof input.name !== "string" ||
    !input.name.trim() ||
    input.name.length > 100 ||
    typeof input.merchant !== "string" ||
    input.merchant.length > 200 ||
    !input.merchant ||
    !validDate(input.nextDue) ||
    ![1, 3, 6, 12].includes(input.intervalMonths)
  )
    throw new Error("Check the name, date and payment interval.");
  cents(input.amountCents);
  if (!input.amountCents) throw new Error("Amount must be positive.");
  if (
    !getDb()
      .prepare("SELECT 1 FROM accounts WHERE id=? AND currency='EUR'")
      .get(input.accountId)
  )
    throw new Error("Choose a EUR account.");
  getDb()
    .prepare(
      `INSERT INTO recurring_payments(id,account_id,merchant,name,amount_cents,next_due,interval_months,active) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,amount_cents=excluded.amount_cents,next_due=excluded.next_due,interval_months=excluded.interval_months,active=excluded.active`,
    )
    .run(
      input.id,
      input.accountId,
      input.merchant,
      input.name.trim(),
      input.amountCents,
      input.nextDue,
      input.intervalMonths,
      input.active === 0 ? 0 : 1,
    );
}
export function recurringIssues(today = athensDate()) {
  const issues: { key: string; title: string; detail: string }[] = [];
  for (const r of recurringPayments().filter((r) => r.active)) {
    const rows = getDb()
      .prepare(
        "SELECT id,date,description,amount_cents FROM transactions WHERE account_id=? AND currency='EUR' AND amount_cents<0 AND scope!='transfer' AND date BETWEEN ? AND ? ORDER BY date,id",
      )
      .all(r.accountId, dayAfter(today, -100), today) as {
      id: number;
      date: string;
      description: string;
      amount_cents: number;
    }[];
    const matches = rows.filter(
        (t) => merchantIdentity(t.description) === r.merchant,
      ),
      last = matches.at(-1);
    if (
      last &&
      -last.amount_cents >
        r.amountCents + Math.max(50, Math.round(r.amountCents * 0.03))
    )
      issues.push({
        key: `price:${r.id}:${last.id}`,
        title: `${r.name}: amount increased`,
        detail: `Latest charge ${(-last.amount_cents / 100).toFixed(2)} EUR; planned ${(r.amountCents / 100).toFixed(2)} EUR. Check before updating the plan.`,
      });
    for (let i = 1; i < matches.length; i++) {
      const a = matches[i - 1],
        b = matches[i];
      if (a.amount_cents === b.amount_cents && b.date <= dayAfter(a.date, 3))
        issues.push({
          key: `duplicate:${r.id}:${b.id}`,
          title: `${r.name}: possible duplicate`,
          detail: `Two equal charges within three days (${a.date}, ${b.date}). They may be legitimate separate purchases.`,
        });
    }
  }
  return issues;
}
export function bankFreshness(today = athensDate()) {
  return getDb()
    .prepare(
      `SELECT a.id,a.name,a.currency,b.uid,b.name AS providerName,substr(replace(b.iban,' ',''),-4) AS accountEnding,b.balance_cents AS balanceCents,b.balance_date AS balanceDate,c.last_sync_at AS lastSyncAt,(c.last_error IS NOT NULL OR b.balance_error IS NOT NULL) AS syncFailed,b.balance_sync_at AS balanceSyncAt,b.currency AS providerCurrency,c.status AS connectionStatus,c.valid_until AS validUntil FROM accounts a LEFT JOIN bank_accounts b ON b.account_id=a.id LEFT JOIN bank_connections c ON c.id=b.connection_id ORDER BY a.name,b.uid`,
    )
    .all()
    .map((raw) => {
      const r = raw as {
        id: string;
        name: string;
        currency: string;
        uid: string | null;
        providerName: string | null;
        accountEnding: string | null;
        balanceCents: number | null;
        balanceDate: string | null;
        lastSyncAt: string | null;
        syncFailed: number;
        connectionStatus: string | null;
        validUntil: string | null;
        balanceSyncAt: string | null;
        providerCurrency: string | null;
      };
      const sync = r.lastSyncAt
        ? Date.parse(
            r.lastSyncAt.includes("T")
              ? r.lastSyncAt
              : r.lastSyncAt.replace(" ", "T") + "Z",
          )
        : NaN;
      const balanceDay = r.balanceDate?.slice(0, 10) ?? "";
      const stale =
        (r.providerCurrency !== null && r.providerCurrency !== r.currency) ||
        !Number.isFinite(sync) ||
        Date.now() - sync > 36 * 3600_000 ||
        sync > Date.now() + 300_000 ||
        !validDate(balanceDay) ||
        balanceDay < dayAfter(today, -1) ||
        balanceDay > today ||
        Boolean(r.syncFailed) ||
        r.connectionStatus !== "active" ||
        Boolean(r.validUntil && Date.parse(r.validUntil) <= Date.now());
      return { ...r, stale };
    });
}
/** Tax still owed for this year, from the tax forecast. Null until the forecast has what it needs. */
export function taxPot(today = athensDate()) {
  const year = Number(today.slice(0, 4)),
    f = taxForecast(year);
  if (!f.income || f.vatRemaining === null) return null;
  return [
    { label: `VAT ${year}`, cents: Math.max(0, f.vatRemaining), due: "with your next VAT returns" },
    { label: `Income tax ${year}`, cents: Math.max(0, f.income.additional + f.receiptCharge), due: `from 31 July ${year + 1}` },
  ];
}
export function cashPlan(today = athensDate()) {
  const inputs = cashInputs(),
    accounts = bankFreshness(today),
    euro = accounts.filter((a) => a.currency === "EUR"),
    until = dayAfter(today, 30);
  // A ledger account must map to exactly one provider balance. Never sum duplicates or assume missing means zero.
  const complete =
    euro.length > 0 &&
    euro.every(
      (a) =>
        a.uid &&
        a.balanceCents !== null &&
        (!a.providerCurrency || a.providerCurrency === "EUR") &&
        euro.filter((b) => a.id === b.id).length === 1,
    );
  const balancesCents = complete
    ? euro.reduce((s, a) => s + a.balanceCents!, 0)
    : null;
  const upcoming: {
    id: string;
    name: string;
    date: string;
    amountCents: number;
    overdue: boolean;
  }[] = [];
  for (const r of recurringPayments().filter((r) => r.active)) {
    let date = r.nextDue;
    let count = 0;
    while (date <= until && count++ < 500) {
      upcoming.push({
        id: r.id + ":" + date,
        name: r.name,
        date,
        amountCents: r.amountCents,
        overdue: date < today,
      });
      date = nextMonth(date, r.intervalMonths);
    }
  }
  const upcomingCents = upcoming.reduce((s, r) => s + r.amountCents, 0),
    stale = accounts.some((a) => a.stale);
  // A reserve you typed wins; otherwise the forecast sets it.
  const pot = inputs.taxReserveCents === null ? taxPot(today) : null,
    taxReserveCents =
      inputs.taxReserveCents ?? (pot ? pot.reduce((s, p) => s + p.cents, 0) : null);
  const availableCents =
    balancesCents !== null && taxReserveCents !== null
      ? balancesCents -
        taxReserveCents -
        inputs.bufferCents -
        upcomingCents
      : null;
  return {
    today,
    until,
    ...inputs,
    taxReserveCents,
    taxPot: pot,
    balancesCents,
    upcomingCents,
    availableCents,
    stale,
    complete,
    accounts,
    upcoming,
    issues: recurringIssues(today),
  };
}
