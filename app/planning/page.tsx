import { getDb } from "@/lib/db";
import {
  cashPlan,
  recurringPayments,
  recurringSuggestions,
} from "@/lib/planning";
import { formatCents } from "@/lib/money";
import { PageHeader } from "../ui";
import { SubmitButton } from "../feedback";
import { updateCash, confirmRecurring } from "./actions";
import {
  BankAccounts,
  PaymentFields,
  PaymentRow,
  shortDate,
} from "./components";

export default async function Planning({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const accountOptions = getDb()
    .prepare("SELECT id,name FROM accounts WHERE currency='EUR' ORDER BY name")
    .all() as { id: string; name: string }[];
  const plan = cashPlan(),
    recurring = recurringPayments(),
    suggestions = recurringSuggestions(),
    query = await searchParams,
    year = plan.today.slice(0, 4);
  const money = (value: number | null) =>
    value === null ? "Not confirmed" : formatCents(value);
  return (
    <div className="cash-plan">
      <PageHeader
        title="Cash plan"
        description={`Your next 30 days, through ${shortDate(plan.until, year)}.`}
      />
      {query.error && (
        <p className="notice" role="alert">
          {query.error}
        </p>
      )}
      {query.saved && (
        <p className="plan-saved" role="status">
          Changes saved.
        </p>
      )}
      <section className="plan-section" aria-labelledby="reserves-title">
        <header className="plan-section-head">
          <h2 id="reserves-title">After reserves & bills</h2>
          <span className="plan-section-note">EUR only</span>
        </header>
        <dl className="planning-equation">
          <div>
            <dt>Bank balances</dt>
            <dd>{money(plan.balancesCents)}</dd>
          </div>
          <div>
            <dt>Tax reserve</dt>
            <dd>{money(plan.taxReserveCents)}</dd>
          </div>
          <div>
            <dt>Upcoming bills</dt>
            <dd>{money(plan.upcomingCents)}</dd>
          </div>
          <div>
            <dt>Extra buffer</dt>
            <dd>{money(plan.bufferCents)}</dd>
          </div>
          <div>
            <dt>Remaining</dt>
            <dd>{money(plan.availableCents)}</dd>
          </div>
        </dl>
        {plan.taxPot && (
          <div className="plan-pot">
            <p>
              Tax reserve, from your tax forecast:{" "}
              {plan.taxPot.map((p, i) => (
                <span key={p.label}>
                  {i > 0 && " · "}
                  {p.label} <b>{formatCents(p.cents)}</b> {p.due}
                </span>
              ))}
            </p>
            <p>
              Keep it in a savings account or money market fund you can
              withdraw from any day, not in stocks. Paying the income tax in
              one go by 31 July has given 2 to 4% off.
            </p>
          </div>
        )}
        <p className="plan-caption">
          Planning estimate, not an AADE debt statement.
        </p>
        {(!plan.complete || plan.stale) && (
          <div className="plan-attention">
            <span>
              {!plan.complete
                ? "Check bank links to confirm your total."
                : "Bank data is outdated or a sync failed."}
            </span>
            <a href="#bank-accounts">Review accounts ↓</a>
          </div>
        )}
        <div className="plan-tools">
          <details className="plan-disclosure">
            <summary>
              {plan.taxReserveCents === null ? "Set reserves" : "Edit reserves"}
            </summary>
            <form action={updateCash} className="form-stack plan-reserve-form">
              <div className="plan-fields">
                <label>
                  Tax reserve (€)
                  <input
                    name="taxReserve"
                    inputMode="decimal"
                    placeholder={plan.taxPot ? "From your tax forecast" : undefined}
                    defaultValue={
                      plan.taxPot || plan.taxReserveCents === null
                        ? ""
                        : (plan.taxReserveCents / 100).toFixed(2)
                    }
                  />
                </label>
                <label>
                  Extra buffer (€)
                  <input
                    name="buffer"
                    inputMode="decimal"
                    required
                    defaultValue={(plan.bufferCents / 100).toFixed(2)}
                  />
                </label>
              </div>
              <p className="plan-caption">
                Leave tax reserve blank to use your tax forecast.
              </p>
              <label>
                Source or assumptions
                <textarea
                  name="note"
                  maxLength={500}
                  defaultValue={plan.note}
                  rows={2}
                  placeholder="Reserve agreed with accountant…"
                />
              </label>
              <SubmitButton pendingLabel="Saving…">Save reserves</SubmitButton>
            </form>
          </details>
          <details className="plan-disclosure">
            <summary>How this is calculated</summary>
            <p>
              No future income is assumed. Unconfirmed suggestions and non-EUR
              accounts are excluded. Overdue bills stay reserved until you move
              their next due date. Missing or duplicate EUR bank mappings or
              missing balances keep the total unconfirmed. This estimate is not
              a spending guarantee.
            </p>
            {plan.note && (
              <p>
                <b>Your assumptions:</b> {plan.note}
              </p>
            )}
          </details>
        </div>
      </section>
      <BankAccounts plan={plan} />
      <section className="plan-section" aria-labelledby="payments-title">
        <header className="plan-section-head">
          <div>
            <h2 id="payments-title">Recurring payments</h2>
            <span className="plan-section-note">
              {recurring.filter((r) => r.active).length} active
            </span>
          </div>
          <a href="#add-bill">Add bill ↓</a>
        </header>
        {!recurring.length ? (
          <p className="plan-empty">
            No confirmed bills yet. Add one or review a suggestion below.
          </p>
        ) : (
          <ul className="plan-records">
            {recurring.map((payment) => (
              <PaymentRow key={payment.id} payment={payment} year={year} />
            ))}
          </ul>
        )}
        <details className="plan-disclosure plan-payment-help">
          <summary>After a bill is paid</summary>
          <p>
            Open the payment and choose “Move to next period” to release the
            reservation. This changes the plan, not your bank transactions.
          </p>
        </details>
        <details className="plan-disclosure plan-add-bill" id="add-bill">
          <summary>Add a recurring bill</summary>
          <form action={confirmRecurring} className="form-stack">
            <label>
              Account
              <select name="accountId" required>
                {accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <input
              type="hidden"
              name="merchant"
              value={"manual:" + crypto.randomUUID()}
            />
            <PaymentFields />
            <SubmitButton pendingLabel="Saving…">Add bill</SubmitButton>
          </form>
        </details>
        {suggestions.length > 0 && (
          <>
            <header className="plan-section-head plan-suggestions-head">
              <h3>
                Suggestions{" "}
                <span className="plan-section-note">{suggestions.length}</span>
              </h3>
              <span className="plan-section-note">
                Not included until confirmed
              </span>
            </header>
            <ul className="plan-records">
              {suggestions.map((payment) => (
                <PaymentRow
                  key={payment.accountId + payment.merchant}
                  payment={payment}
                  year={year}
                />
              ))}
            </ul>
          </>
        )}
        {plan.issues.map((issue) => (
          <details className="plan-issue" key={issue.key}>
            <summary>{issue.title}</summary>
            <p>{issue.detail}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
