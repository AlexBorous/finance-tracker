import Link from "next/link";
import { formatCents } from "@/lib/money";
import type { cashPlan, Recurring, Suggestion } from "@/lib/planning";
import { SubmitButton } from "../feedback";
import { confirmRecurring, advanceRecurring } from "./actions";

type Plan = ReturnType<typeof cashPlan>;
export function shortDate(value: string | null, year: string) {
  if (!value) return "Unknown";
  const day = value.slice(0, 10),
    date = new Date(day + "T12:00:00Z");
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) !== year ? { year: "numeric" as const } : {}),
    timeZone: "Europe/Athens",
  }).format(date);
}
function Chevron() {
  return (
    <svg
      className="plan-chevron"
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="m6 8 4 4 4-4" />
    </svg>
  );
}
export function BankAccounts({ plan }: { plan: Plan }) {
  const attention = plan.accounts.filter((a) => a.stale).length;
  return (
    <section
      className="plan-section"
      id="bank-accounts"
      aria-labelledby="bank-title"
    >
      <header className="plan-section-head">
        <div>
          <h2 id="bank-title">Bank accounts</h2>
          <span className="plan-section-note">
            {attention ? `${attention} need attention` : "All up to date"}
          </span>
        </div>
        <Link href="/connect">Manage connections ↗</Link>
      </header>
      <div className="bank-columns" aria-hidden="true">
        <span>Account</span>
        <span>Balance</span>
        <span>As of</span>
        <span>Status</span>
        <span />
      </div>
      <ul className="plan-records">
        {plan.accounts.map((a, i) => {
          const copies = plan.accounts.filter((b) => b.id === a.id).length;
          const status = !a.uid
            ? "Not connected"
            : a.syncFailed
              ? "Sync failed"
              : a.stale
                ? "Outdated"
                : "Current";
          const tone =
            !a.uid || a.syncFailed ? "error" : a.stale ? "warning" : "current";
          const identity = a.accountEnding
            ? `•• ${a.accountEnding}`
            : copies > 1
              ? `Link ${plan.accounts.slice(0, i + 1).filter((b) => b.id === a.id).length}`
              : a.currency;
          return (
            <li key={a.uid ?? a.id}>
              <details className="bank-account">
                <summary className="bank-row">
                  <span className="bank-identity">
                    <b>{a.name}</b>
                    <small>
                      {identity}
                      {a.accountEnding || copies > 1 ? ` · ${a.currency}` : ""}
                    </small>
                  </span>
                  <span className="bank-balance">
                    {a.currency !== "EUR"
                      ? "Excluded"
                      : a.balanceCents === null
                        ? "Unavailable"
                        : formatCents(a.balanceCents)}
                  </span>
                  <span className="bank-date">
                    <span className="sr-only">Balance as of </span>
                    {shortDate(a.balanceDate, plan.today.slice(0, 4))}
                  </span>
                  <span className={`plan-status ${tone}`}>{status}</span>
                  <Chevron />
                </summary>
                <div className="bank-detail">
                  <dl>
                    <div>
                      <dt>Balance date</dt>
                      <dd>{a.balanceDate ?? "Unknown"}</dd>
                    </div>
                    <div>
                      <dt>Last successful sync</dt>
                      <dd>{a.lastSyncAt ? `${a.lastSyncAt} UTC` : "Never"}</dd>
                    </div>
                    {a.balanceSyncAt && (
                      <div>
                        <dt>Balance refreshed</dt>
                        <dd>{a.balanceSyncAt} UTC</dd>
                      </div>
                    )}
                    {a.providerName && a.providerName !== a.name && (
                      <div>
                        <dt>Bank account name</dt>
                        <dd>{a.providerName}</dd>
                      </div>
                    )}
                  </dl>
                  {copies > 1 && (
                    <p className="plan-detail-warning">
                      {copies} bank links share this ledger account. Review the
                      mapping to confirm your cash total.
                    </p>
                  )}
                  {a.currency !== "EUR" && (
                    <p className="muted">Excluded from the EUR cash plan.</p>
                  )}
                  <Link href="/connect">
                    {a.stale ? "Check connection" : "Connection details"} ↗
                  </Link>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      {!plan.accounts.length && (
        <p className="muted">Connect a bank to see its balance here.</p>
      )}
    </section>
  );
}
export function PaymentFields({
  payment,
}: {
  payment?: Recurring | Suggestion;
}) {
  return (
    <>
      <div className="plan-fields">
        <label>
          Name
          <input
            name="name"
            defaultValue={payment?.name}
            required
            maxLength={100}
          />
        </label>
        <label>
          Amount (€)
          <input
            name="amount"
            inputMode="decimal"
            required
            defaultValue={payment ? (payment.amountCents / 100).toFixed(2) : ""}
          />
        </label>
        <label>
          Next due
          <input
            name="nextDue"
            type="date"
            required
            defaultValue={payment?.nextDue}
          />
        </label>
        <label>
          Every
          <select
            name="intervalMonths"
            defaultValue={payment?.intervalMonths ?? 1}
          >
            {[1, 3, 6, 12].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "Month" : `${n} months`}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
export function PaymentRow({
  payment,
  year,
}: {
  payment: Recurring | Suggestion;
  year: string;
}) {
  const confirmed = "id" in payment;
  return (
    <li>
      <details className="payment-record">
        <summary className="payment-summary">
          <span className="payment-identity">
            <b>{payment.name}</b>
            <small>
              {confirmed
                ? payment.active
                  ? `Due ${shortDate(payment.nextDue, year)} · Every ${payment.intervalMonths === 1 ? "month" : `${payment.intervalMonths} months`}`
                  : "Paused"
                : `${payment.occurrences} payments found · Review suggestion`}
            </small>
          </span>
          <span className="payment-amount">
            {formatCents(payment.amountCents)}
          </span>
          <Chevron />
        </summary>
        <div className="payment-editor">
          <form action={confirmRecurring} className="form-stack">
            {confirmed && <input type="hidden" name="id" value={payment.id} />}
            <input type="hidden" name="accountId" value={payment.accountId} />
            <input type="hidden" name="merchant" value={payment.merchant} />
            <PaymentFields payment={payment} />
            {confirmed && (
              <label className="plan-status-field">
                Status
                <select name="active" defaultValue={payment.active}>
                  <option value="1">Active</option>
                  <option value="0">Paused</option>
                </select>
              </label>
            )}
            <SubmitButton pendingLabel="Saving…">
              {confirmed ? "Save changes" : "Confirm payment"}
            </SubmitButton>
          </form>
          {confirmed && (
            <form action={advanceRecurring} className="payment-advance">
              <input type="hidden" name="id" value={payment.id} />
              <SubmitButton className="ghost" pendingLabel="Updating…">
                Move to next period →
              </SubmitButton>
            </form>
          )}
        </div>
      </details>
    </li>
  );
}
