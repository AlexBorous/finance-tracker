import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { clientShortName, periodLabel } from "@/lib/invoices";
import { getSettings } from "@/lib/config";
import { coverage, monthEnd, monthsOfYear, myDataReceived, spendingByCategory, vatFor } from "@/lib/stats";
import { myDataConfigured } from "@/lib/mydata";
import { BudgetBars, CategoryBars, Legend, Progress, YearBars } from "./charts";
import { budgetStatus } from "@/lib/budget";
import { TaxPlanner } from "./tax-planner";
import { Icon } from "./icons";
import { withholdingFor, taxHealth } from "@/lib/tax-metrics";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function athensNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Καλημέρα until noon, Καλησπέρα after, Καληνύχτα late at night. */
/** "2026-11-30" → "30 Nov". */
function dayMonth(iso: string) {
  return `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
}

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Καλημέρα";
  if (hour >= 12 && hour < 23) return "Καλησπέρα";
  return "Καληνύχτα";
}

function quarterOf(month: string) {
  const [y, m] = month.split("-").map(Number);
  const q = Math.floor((m - 1) / 3);
  return { label: `Q${q + 1}`, from: `${y}-${String(q * 3 + 1).padStart(2, "0")}-01`, to: monthEnd(`${y}-${String(q * 3 + 3).padStart(2, "0")}`) };
}

const n = (sql: string, ...p: unknown[]) => ((getDb().prepare(sql).get(...p) as { s: number | null }).s ?? 0);

export default async function Overview({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const now = athensNow();
  const currentMonth = now.date.slice(0, 7);
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : currentMonth;
  const year = month.slice(0, 4);
  const settings = getSettings();
  const db = getDb();

  const months = monthsOfYear(year);
  const cov = coverage();
  const firstDataMonth = cov.first?.slice(0, 7) ?? null;
  const ytd = months.reduce(
    (a, r) => ({ bizIn: a.bizIn + r.bizIn, bizOut: a.bizOut + r.bizOut, persOut: a.persOut + r.persOut, persIn: a.persIn + r.persIn, taxes: a.taxes + r.taxes, invoiced: a.invoiced + r.invoicedNet }),
    { bizIn: 0, bizOut: 0, persOut: 0, persIn: 0, taxes: 0, invoiced: 0 },
  );
  const spentYtd = ytd.bizOut + ytd.persOut + ytd.taxes;
  const kept = ytd.bizIn + ytd.persIn - spentYtd;

  // Full months only for the average (the first month is partial, the current one isn't over).
  const full = months.filter((r) => r.txCount > 0 && r.month !== currentMonth && r.month !== firstDataMonth);
  const avgPersonal = full.length ? Math.round(full.reduce((s, r) => s + r.persOut, 0) / full.length) : null;
  const quietest = full.length > 1 ? full.reduce((a, b) => (b.persOut < a.persOut ? b : a)) : null;

  const withheldY = withholdingFor(`${year}-01-01`, `${year}-12-31`);
  const health = taxHealth(Number(year));
  const q = quarterOf(month);
  const vatQ = vatFor(q.from, q.to);
  const cats = spendingByCategory(`${year}-01-01`, `${year}-12-31`);

  // This month
  const mm = months.find((r) => r.month === month)!;
  const mFrom = `${month}-01`, mTo = monthEnd(month);
  const isCurrent = month === currentMonth;
  const daysIn = Number(mTo.slice(8, 10));
  const dayOfMonth = isCurrent ? Number(now.date.slice(8, 10)) : daysIn;
  const budget = budgetStatus(month, isCurrent ? dayOfMonth / daysIn : 1);
  const toReview = n(`SELECT COUNT(*) s FROM transactions WHERE needs_review = 1 AND date BETWEEN ? AND ?`, mFrom, mTo);
  const reviewAll = n(`SELECT COUNT(*) s FROM transactions WHERE needs_review = 1`);
  const aade = myDataReceived(mFrom, mTo);
  const vatM = vatFor(mFrom, mTo);
  const aadeOn = myDataConfigured();

  const today = now.date;
  const dueDrafts = db.prepare(`SELECT i.id, c.name, i.issue_date, i.total_cents FROM invoices i JOIN clients c ON c.id=i.client_id WHERE status='draft' AND issue_date <= date(?, '+5 days') ORDER BY issue_date`).all(today) as { id: number; name: string; issue_date: string; total_cents: number }[];
  const overdue = db.prepare(`SELECT i.id, c.name, i.due_date, i.payable_cents FROM invoices i JOIN clients c ON c.id=i.client_id WHERE status='issued' AND due_date < ? ORDER BY due_date`).all(today) as { id: number; name: string; due_date: string; payable_cents: number }[];
  const openAudit = n("SELECT COUNT(*) s FROM audit_items WHERE status != 'answered' AND discarded_at IS NULL");
  const questions = db.prepare("SELECT id, topic, question, status FROM audit_items WHERE status != 'answered' AND discarded_at IS NULL ORDER BY status = 'sent', id LIMIT 3").all() as { id: number; topic: string; question: string; status: string }[];
  const questionTopic: Record<string, string> = { vat: "VAT", "income-tax": "Income tax", efka: "ΕΦΚΑ", einvoicing: "Invoicing", categorisation: "Categories", other: "Other" };

  const [y, mo] = month.split("-").map(Number);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const partial = Boolean(cov.first && cov.first > `${year}-01-01` && cov.first.slice(0, 4) === year);
  const sinceLabel = cov.first ? dayMonth(cov.first) : "";
  const missingMonths = firstDataMonth && firstDataMonth > `${year}-01` ? months.filter((r) => r.month < firstDataMonth).length : 0;

  return (
    <div className="overview workbench-overview">
      <header className="ov-head">
        <div className="row">
          <h1 className="dashboard-title">Overview</h1>
          <span className="spacer" />
          <nav className="yearnav" aria-label="Year">
            <Link href={`/?m=${Number(year) - 1}-12`} aria-label={`View ${Number(year) - 1}`}>←</Link>
            <span>{year}</span>
            <Link href={`/?m=${Number(year) + 1}-01`} aria-label={`View ${Number(year) + 1}`}>→</Link>
            {year !== currentMonth.slice(0, 4) && <Link href="/">This year</Link>}
          </nav>
        </div>
        <p className="dashboard-caption">{greeting(now.hour)}{settings.owner.greeting_name ? `, ${settings.owner.greeting_name}` : ""}.</p>
      </header>

      <nav className="overview-anchors" aria-label="Overview sections"><a href="#preparation-title">Preparation</a><Link href="/planning">Cash plan & recurring bills</Link><a href="#cash-flow">Cash flow</a><a href="#budget">Spending</a><Link href={`/aade?y=${year}`}>Open tax workspace <Icon name="arrow" /></Link></nav>
      <div className="preparation-layout">
        <section className="preparation" aria-labelledby="preparation-title">
          <div className="preparation-heading"><h2 id="preparation-title">Needs your attention</h2><Link href="/transactions?review=1">Open review <Icon name="arrow" /></Link></div>
          {dueDrafts.length > 0 && (() => {
            const late = dueDrafts.filter((d) => d.issue_date < today).length;
            return <Link className="preparation-row" href={dueDrafts.length === 1 ? `/invoices/${dueDrafts[0].id}` : "/invoices?status=draft"}>
              <span className="prep-symbol prep-number">{dueDrafts.length}</span>
              <span><b>{dueDrafts.length === 1 ? "Invoice to issue" : "Invoices to issue"}</b><small>{dueDrafts.map((d) => `${clientShortName(d.name)} · ${dayMonth(d.issue_date)}`).join(", ")}</small></span>
              <span className={`prep-status ${late ? "overdue" : "attention"}`}>{late ? `${late} past issue date` : `Issue by ${dayMonth(dueDrafts[0].issue_date)}`}</span><Icon name="arrow" />
            </Link>;
          })()}
          {overdue.length > 0 && (
            <Link className="preparation-row" href={overdue.length === 1 ? `/invoices/${overdue[0].id}` : "/invoices?status=overdue"}>
              <span className="prep-symbol prep-number">{overdue.length}</span>
              <span><b>{overdue.length === 1 ? "Payment overdue" : "Payments overdue"}</b><small>{overdue.map((d) => `${clientShortName(d.name)} · ${formatCents(d.payable_cents)} since ${dayMonth(d.due_date)}`).join(", ")}</small></span>
              <span className="prep-status overdue">Chase payment</span><Icon name="arrow" />
            </Link>
          )}
          <Link className="preparation-row" href={`/transactions?y=${year}&review=1`}>
            <span className="prep-symbol prep-number">{health.review.count}</span>
            <span><b>Review bank transactions</b><small>Confirm categories and supporting records</small></span>
            <span className={`prep-status ${health.review.count ? "attention" : "complete"}`}>{health.review.count ? `${health.review.count} to review` : "Caught up"}</span><Icon name="arrow" />
          </Link>
          <Link className="preparation-row" href={`/aade?y=${year}#tax-health`}>
            <span className="prep-symbol prep-number">{health.unclassified}</span>
            <span><b>Vendor categories to check</b><small>Review how purchases are classified</small></span>
            <span className={`prep-status ${health.unclassified ? "attention" : "complete"}`}>{health.unclassified ? "Needs checking" : "No flags"}</span><Icon name="arrow" />
          </Link>
          <Link className="preparation-row" href={`/aade?y=${year}#tax-health`}>
            <span className="prep-symbol prep-number">{health.paymentEvidence.count}</span>
            <span><b>Payment evidence to check</b><small>Invoices over €500 net without a linked bank payment</small></span>
            <span className="prep-status">Check records</span><Icon name="arrow" />
          </Link>
          <TaxPlanner year={Number(year)} compact />
        </section>
        <aside className="quarter-workspace" aria-labelledby="quarter-title">
          <div className="quarter-head"><h2 id="quarter-title">VAT position</h2><span>{q.label} / {year}</span></div>
          <dl className="quarter-equation">
            <div><dt>VAT charged</dt><dd>{formatCents(vatQ.out)}</dd></div>
            <div><dt>Input VAT recorded</dt><dd>{formatCents(vatQ.input)}</dd></div>
            <div className="quarter-difference"><dt>Recorded difference</dt><dd>{formatCents(vatQ.due)}</dd></div>
          </dl>
          <p>Before payments and credits. Input VAT remains subject to review.</p>
          <Link href={`/aade?y=${year}#vat-workspace`}>Reconcile VAT <Icon name="arrow" /></Link>
        </aside>
      </div>
      <section className="accountant-inbox" aria-labelledby="accountant-title">
        <div className="inbox-heading"><div><h2 id="accountant-title">With your accountant <span>{openAudit}</span></h2><p>Open questions and the evidence behind them.</p></div><Link href="/audit#accountant-message">Prepare message <Icon name="arrow" /></Link></div>
        {questions.length ? <div className="inbox-questions">{questions.map(question => <Link href={`/audit?focus=${question.id}#question-${question.id}`} key={question.id} className="inbox-question"><span className="inbox-topic">{questionTopic[question.topic] ?? question.topic}</span><span className="inbox-question-text" lang="el">{question.question}</span><span className="inbox-status">{question.status === "sent" ? "Awaiting reply" : "Not sent"}</span><Icon name="arrow" /></Link>)}</div> : <p className="inbox-empty">No open questions. <Link href="/audit#add-question">Add a question for your accountant</Link>.</p>}
        {openAudit > questions.length && <Link className="inbox-more" href="/audit">View all {openAudit} questions <Icon name="arrow" /></Link>}
      </section>
      <div className="overview-section-heading"><h2>The year in your records</h2><a href="#cash-flow">Explore cash flow <Icon name="arrow" /></a></div>

      <dl id="year-summary" className="strip records-strip" style={{ ["--d" as string]: "80ms" }}>
        <div><dt>{partial ? `Kept since ${sinceLabel}` : "Kept this year"}</dt><dd className={kept >= 0 ? "in" : "bad"}>{formatCents(kept)}</dd><span>money in minus money out</span></div>
        <div><dt>Invoiced, net</dt><dd>{formatCents(ytd.invoiced)}</dd><span>{aadeOn ? "your invoices plus myDATA" : "invoices recorded here"}</span></div>
        <div><dt>ΠΦΕ withheld</dt><dd>{formatCents(withheldY)}</dd><span>credit against income tax</span></div>
        <div><dt>Typical month</dt><dd>{avgPersonal === null ? "—" : formatCents(avgPersonal)}</dd><span>personal spending, full months</span></div>
      </dl>

      <section id="cash-flow" className="panel reveal" style={{ ["--d" as string]: "140ms" }}>
        <div className="row panel-head">
          <h2>Month by month</h2>
          <span className="spacer" />
          <Legend />
        </div>
        <p className="chart-scroll-hint">Swipe across the chart to explore each month.</p>
        <div className="chart-scroll" tabIndex={0} role="region" aria-label="Monthly cash flow chart, scroll horizontally on small screens">
          <YearBars months={months} firstDataMonth={firstDataMonth} currentMonth={currentMonth} selected={month} />
        </div>
        {missingMonths > 0 && (
          <p className="foot">
            The dots before {MONTH_NAMES[missingMonths]} are your invoices from myDATA. Bank feeds only reach back 90 days, so the bars start on {cov.first}. To fill {MONTH_NAMES[0]} to {MONTH_NAMES[missingMonths - 1]}, export statements from
            Eurobank (one per account) and Revolut and drop them on <Link href="/import">Import</Link>. Nothing gets counted twice.
          </p>
        )}
        {quietest && <p className="foot fact">Your quietest month so far was {MONTH_NAMES[Number(quietest.month.slice(5)) - 1]}, with {formatCents(quietest.persOut)} of personal spending.</p>}
      </section>

      <nav className="task-shortcuts no-print" aria-label="Quick tasks">
        <Link href="/invoices?status=overdue"><b>Collect payments <Icon name="arrow" /></b><span>{overdue.length ? `${overdue.length} overdue invoices` : "Check unpaid invoices"}</span></Link>
        <Link href="/invoices?status=draft"><b>Prepare invoices <Icon name="arrow" /></b><span>{dueDrafts.length ? `${dueDrafts.length} drafts due soon` : "Open your invoice drafts"}</span></Link>
        <Link href="/connect"><b>Check bank coverage <Icon name="arrow" /></b><span>{cov.first ? `Records start ${cov.first}` : "Connect or import your accounts"}</span></Link>
      </nav>
      <section className="panel reveal" id="budget" style={{ ["--d" as string]: "170ms" }}>
        <div className="budget-head">
          <h2>Budget · {periodLabel(month)}</h2>
          <span className={`big ${budget.monthSpent > budget.monthBudget ? "bad" : budget.monthSpent > budget.monthPace * 1.1 ? "warnc" : "in"}`}>
            {formatCents(budget.monthSpent)}
          </span>
          <span className="muted tiny">
            of {formatCents(budget.monthBudget)}
            {isCurrent
              ? budget.monthSpent <= budget.monthPace
                ? ` · on pace, ${formatCents(budget.monthPace - budget.monthSpent)} under`
                : ` · ${formatCents(budget.monthSpent - budget.monthPace)} ahead of pace for day ${dayOfMonth}`
              : budget.monthSpent <= budget.monthBudget ? " · stayed within it" : ` · ${formatCents(budget.monthSpent - budget.monthBudget)} over`}
          </span>
          <Link href="/budget">Edit limits</Link>
        </div>
        {isCurrent && <Progress value={Math.min(1, budget.monthSpent / Math.max(1, budget.monthBudget))} label="Budget used" />}
        <BudgetBars rows={budget.rows} other={budget.other} monthHref={`m=${month}`} />
        <p className="foot">The tick on each bar is where an even pace would put you today. Lump payments (rent, trips) are spread over their months.</p>
      </section>

      <div className="split reveal" style={{ ["--d" as string]: "200ms" }}>
        <section className="panel">
          <h2>Where it went in {year}</h2>
          <CategoryBars rows={cats} query={`&y=${year}`} />
        </section>

        <section className="panel month" id="month">
          <div className="row panel-head">
            <h2>{periodLabel(month)}</h2>
            <span className="spacer" />
            <Link href={`/?m=${prev}#month`} aria-label="Previous month">←</Link>
            <Link href={`/?m=${next}#month`} aria-label="Next month">→</Link>
          </div>
          {isCurrent && (
            <>
              <Progress value={dayOfMonth / daysIn} label="Month progress" />
              <p className="muted tiny">Day {dayOfMonth} of {daysIn}</p>
            </>
          )}
          <dl className="mini">
            <div><dt>In from clients</dt><dd className="in">{formatCents(mm.bizIn)}</dd></div>
            <div><dt>Personal spending</dt><dd>{formatCents(mm.persOut)}</dd>
              {avgPersonal !== null && avgPersonal > 0 && (
                <span className={mm.persOut > avgPersonal * (dayOfMonth / daysIn) * 1.15 ? "warnc" : "muted"}>
                  {isCurrent
                    ? `${Math.round((mm.persOut / avgPersonal) * 100)}% of a typical month, ${Math.round((dayOfMonth / daysIn) * 100)}% of the way in`
                    : `${mm.persOut > avgPersonal ? "above" : "below"} a typical month`}
                </span>
              )}
            </div>
            <div><dt>Business costs</dt><dd>{formatCents(mm.bizOut)}</dd></div>
            <div><dt>Tax &amp; ΕΦΚΑ paid</dt><dd>{formatCents(mm.taxes)}</dd></div>
            <div><dt>VAT on your invoices</dt><dd>{formatCents(vatM.out)}</dd></div>
            <div>
              <dt>Expenses in myDATA</dt>
              {aadeOn ? (
                <><dd>{aade.count} · {formatCents(aade.gross)}</dd><span className="muted">{formatCents(aade.vat)} provisional input VAT</span></>
              ) : (
                <dd className="tiny"><Link href="/aade">Connect AADE</Link></dd>
              )}
            </div>
          </dl>
          <div className="month-foot">
            {reviewAll === 0 ? (
              <p className="allclear"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>Everything is sorted.</p>
            ) : (
              <p><Link href="/transactions?review=1">{reviewAll} to review</Link>{toReview > 0 && toReview !== reviewAll ? ` · ${toReview} this month` : ""}</p>
            )}
            <p><Link href="/audit">{openAudit ? `${openAudit} question${openAudit === 1 ? "" : "s"} for the accountant` : "Accountant queue is empty"}</Link></p>
          </div>
        </section>
      </div>
    </div>
  );
}
