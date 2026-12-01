import Link from "next/link";
import type { CategoryTotal, MonthRow } from "@/lib/stats";
import { formatCents } from "@/lib/money";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Rounded-up axis maximum with 3 friendly ticks (e.g. 12.000 → 0, 5k, 10k, 15k). */
function niceMax(v: number) {
  if (v <= 0) return 100_000;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * exp).find((s) => s * 3 >= v) ?? exp * 10;
  return step * 3;
}
const kEur = (cents: number) => (cents >= 100_000 ? `${Math.round(cents / 100_000)}k` : `${Math.round(cents / 100)}`);

/**
 * Twelve months, each with money in (left) and money out stacked by kind (right).
 * Months before your bank data starts are drawn as empty outlines, not zeros.
 */
export function YearBars({ months, firstDataMonth, currentMonth, selected }: { months: MonthRow[]; firstDataMonth: string | null; currentMonth: string; selected: string }) {
  const W = 720, H = 250, top = 14, bottom = 28, left = 34;
  const plotH = H - top - bottom;
  const colW = (W - left) / 12;
  const barW = Math.min(18, colW * 0.3);
  const max = niceMax(Math.max(...months.map((m) => Math.max(m.bizIn + m.persIn, m.bizOut + m.persOut + m.taxes, m.invoicedNet))));
  const y = (c: number) => top + plotH - (c / max) * plotH;
  const ticks = [0, max / 3, (2 * max) / 3, max];

  return (
    <svg className="yearbars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in and out per month">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={W} y1={y(t)} y2={y(t)} className="grid-line" />
          <text x={left - 6} y={y(t) + 4} className="axis" textAnchor="end">{kEur(t)}</text>
        </g>
      ))}
      {months.map((m, i) => {
        const x0 = left + i * colW + colW / 2;
        const before = !firstDataMonth || m.month < firstDataMonth;
        const future = m.month > currentMonth;
        const inTotal = m.bizIn + m.persIn;
        const stack = [
          { k: "biz", v: m.bizOut },
          { k: "tax", v: m.taxes },
          { k: "pers", v: m.persOut },
        ];
        let acc = 0;
        const isSel = m.month === selected;
        return (
          <Link key={m.month} href={`/?m=${m.month}#month`} className={`m${isSel ? " sel" : ""}`} style={{ ["--i" as string]: i }}>
            <title>
              {before && !future ? `${MONTHS[i]}: invoiced ${formatCents(m.invoicedNet)} net · no bank data for this month yet` : `${MONTHS[i]}: invoiced ${formatCents(m.invoicedNet)} net, in ${formatCents(inTotal)} (clients ${formatCents(m.bizIn)}), out ${formatCents(m.bizOut + m.persOut + m.taxes)} — business ${formatCents(m.bizOut)}, taxes ${formatCents(m.taxes)}, personal ${formatCents(m.persOut)}`}
            </title>
            <rect x={x0 - colW / 2 + 2} y={top} width={colW - 4} height={plotH} className="hit" rx={6} />
            {before && !future ? (
              <>
                <rect x={x0 - barW - 1} y={top + plotH * 0.35} width={barW * 2 + 2} height={plotH * 0.65} className="nodata" rx={3} />
                {m.invoicedNet > 0 && <circle className="inv-dot" cx={x0} cy={y(m.invoicedNet)} r={3.2} />}
              </>
            ) : (
              <>
                {inTotal > 0 && <rect className="bar in" x={x0 - barW - 1} y={y(inTotal)} width={barW} height={Math.max(1, y(0) - y(inTotal))} rx={2.5} />}
                {m.bizIn > 0 && m.persIn > 0 && <line className="split" x1={x0 - barW - 1} x2={x0 - 1} y1={y(m.persIn)} y2={y(m.persIn)} />}
                {stack.map((s) => {
                  if (s.v <= 0) return null;
                  const yTop = y(acc + s.v), yBot = y(acc);
                  acc += s.v;
                  return <rect key={s.k} className={`bar ${s.k}`} x={x0 + 1} y={yTop} width={barW} height={Math.max(1, yBot - yTop)} rx={2.5} />;
                })}
                {m.invoicedNet > 0 && <circle className="inv-dot" cx={x0 - barW / 2 - 1} cy={y(m.invoicedNet)} r={3.2} />}
              </>
            )}
            <text x={x0} y={H - 9} className={`axis month${m.month === currentMonth ? " now" : ""}`} textAnchor="middle">{MONTHS[i]}</text>
          </Link>
        );
      })}
    </svg>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span><i className="sw in" />Money in</span>
      <span><i className="sw inv" />Invoiced (net)</span>
      <span><i className="sw biz" />Business costs</span>
      <span><i className="sw tax" />Tax &amp; ΕΦΚΑ</span>
      <span><i className="sw pers" />Personal</span>
      <span><i className="sw nodata" />No bank data yet</span>
    </div>
  );
}

/** Horizontal bars, one per category, scaled to the largest. */
export function CategoryBars({ rows, limit = 9, query = "" }: { rows: CategoryTotal[]; limit?: number; query?: string }) {
  const shown = rows.slice(0, limit);
  const rest = rows.slice(limit).reduce((s, r) => s + r.cents, 0);
  const max = Math.max(1, ...shown.map((r) => r.cents));
  const total = rows.reduce((s, r) => s + r.cents, 0);
  if (!rows.length) return <p className="muted">Nothing spent in this range yet.</p>;
  return (
    <ol className="catbars">
      {shown.map((r, i) => (
        <li key={r.id + r.scope} style={{ ["--w" as string]: `${(r.cents / max) * 100}%`, ["--i" as string]: i }}>
          <Link href={`/transactions?category=${r.id}${query}`} className="catlink">
            <span className="cat-label">{r.label}{r.scope === "business" && <em> · business</em>}</span>
            <span className="cat-val">{formatCents(r.cents)} <small>{Math.round((r.cents / total) * 100)}%</small></span>
            <span className={`cat-track ${r.scope}`}><span /></span>
          </Link>
        </li>
      ))}
      {rest > 0 && <li className="muted cat-rest">Everything else: {formatCents(rest)}</li>}
    </ol>
  );
}

/** A thin progress bar for "how far into the month / quarter are we". */
export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

/**
 * Budget bars: fill = spent, thin tick = where you'd be at an even pace today.
 * Over the limit the bar turns red; ahead of pace it turns amber.
 */
export function BudgetBars({ rows, other, monthHref }: { rows: import("@/lib/budget").BudgetRow[]; other: number; monthHref: string }) {
  const sorted = [...rows].sort((a, b) => b.spent / b.cap - a.spent / a.cap);
  return (
    <ol className="budget">
      {sorted.map((r, i) => {
        const pct = r.cap ? r.spent / r.cap : 0;
        const state = r.spent > r.cap ? "over" : r.window === 1 && r.spent > r.pace * 1.1 && r.spent > 0 ? "ahead" : "ok";
        const left = r.cap - r.spent;
        return (
          <li key={r.category} className={state} style={{ ["--w" as string]: `${Math.min(1, pct) * 100}%`, ["--p" as string]: `${Math.min(1, r.pace / r.cap) * 100}%`, ["--i" as string]: i }}>
            <a href={`/transactions?category=${r.category}&${monthHref}`} className="b-link">
              <span className="b-label">{r.label}{r.window > 1 && <em> · {r.window === 12 ? "per year" : `per ${r.window} months`}</em>}</span>
              <span className="b-val">
                {formatCents(r.spent)} <small>of {formatCents(r.cap)}</small>
              </span>
              <span className="b-track"><span className="b-fill" /><span className="b-pace" /></span>
              <span className="b-note">{left >= 0 ? `${formatCents(left)} left` : `${formatCents(-left)} over`}</span>
            </a>
          </li>
        );
      })}
      {other > 0 && <li className="b-other muted">Not budgeted or not sorted yet: {formatCents(other)}</li>}
    </ol>
  );
}
