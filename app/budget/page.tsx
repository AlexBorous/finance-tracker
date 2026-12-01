import { CATEGORIES } from "@/lib/categories";
import { formatCents } from "@/lib/money";
import { getBudgets, monthlyPlan } from "@/lib/budget";
import { saveBudgets } from "../actions";
import { PageHeader, SectionLinks } from "../ui";
import { SubmitButton } from "../feedback";

const PERSONAL = CATEGORIES.filter((c) => c.scope === "personal" && c.kind === "expense");
const euros = (c: number) => (c / 100).toFixed(2);

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const budgets = new Map(getBudgets().map((b) => [b.category, b]));
  const plan = monthlyPlan(new Date().toISOString().slice(0, 7));
  return (
    <div className="overview">
      <PageHeader title="Spending limits" description="Set a monthly allowance for each personal category. Blank means no limit." actions={<a href="/#budget">See spending against limits</a>} />
      <SectionLinks links={[{ href: "#monthly-plan", label: "Monthly outlook" }, { href: "#edit-limits", label: "Edit category limits" }]} />
      <p id="monthly-plan" className="lede" style={{ marginTop: 10 }}>
        A typical month brings in <b className="in">{formatCents(plan.income)}</b> after VAT and ΠΦΕ. Tax and ΕΦΚΑ take about{" "}
        <b>{formatCents(plan.taxes)}</b>, and your limits add up to <b>{formatCents(plan.budget)}</b>.{" "}
        {plan.left >= 0
          ? <>That leaves <b className="in">{formatCents(plan.left)}</b> a month to save.</>
          : <>That&apos;s <b className="bad">{formatCents(-plan.left)}</b> a month more than comes in.</>}
      </p>
      <p className="muted tiny" style={{ maxWidth: "62em" }}>
        Income is the average of the invoices issued in the last 6 months, net of ΠΦΕ. VAT isn&apos;t yours, so it&apos;s left out.
        Tax and ΕΦΚΑ are the average over the {plan.taxMonths} full month{plan.taxMonths === 1 ? "" : "s"} of bank data; they include old tax debts being paid off, which will end.
      </p>
      {saved && <div role="status" className="notice ok">Saved. The overview uses the new limits.</div>}

      <form id="edit-limits" action={saveBudgets} className="panel" style={{ marginTop: 18 }}>
        <div className="budget-grid head"><span>Category</span><span>Per month</span><span>Paid</span></div>
        {PERSONAL.map((c) => {
          const b = budgets.get(c.id);
          return (
            <div key={c.id} className="budget-grid">
              <span>{c.label}</span>
              <span className="euro"><input name={`cap:${c.id}`} inputMode="decimal" defaultValue={b ? euros(b.monthly_cents) : ""} placeholder="no limit" aria-label={`${c.label} per month`} /> €</span>
              <select name={`every:${c.id}`} defaultValue={String(b?.every_months ?? 1)} aria-label={`${c.label} paid every`}>
                <option value="1">every month</option>
                <option value="3">every 3 months</option>
                <option value="6">every 6 months</option>
                <option value="12">once a year</option>
              </select>
            </div>
          );
        })}
        <div className="row" style={{ marginTop: 14 }}>
          <SubmitButton className="primary" pendingLabel="Saving limits…">Save limits</SubmitButton>
          <span className="muted tiny">
            &quot;Every 6 months&quot; compares the last 6 months against 6× the limit, so a rent payment for six months doesn&apos;t blow one month.
          </span>
        </div>
      </form>
    </div>
  );
}
