import Link from "next/link";
import {receipts} from "@/lib/receipts";
import { getDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { CATEGORIES, CATEGORY_BY_ID } from "@/lib/categories";
import { merchantKey, prettyDescription } from "@/lib/merchant";
import { askAccountantAbout, categoriseTransaction, confirmMerchant, confirmTransaction, uploadSortedCategories } from "../actions";
import { merchantRuleFor, rowsForMerchantRule } from "@/lib/transaction-edit";
import { AutoFilters, CategoryPicker } from "./client";
import { SubmitButton } from "../feedback";

interface Row {
  id: number; date: string; description: string; amount_cents: number; scope: string; category: string | null; rule_id: string | null;
  needs_review: number; account_id: string; account: string; account_scope: string; note: string | null; invoice_id: number | null;
}

type Search = { sorted?: string; sortedSkipped?: string; sortError?: string; review?: string; account?: string; m?: string; y?: string; category?: string; scope?: string; q?: string; limit?: string; focus?: string };

const OPTIONS = [
  { label: "Personal", scope: "personal" },
  { label: "Business", scope: "business" },
  { label: "Between my accounts", scope: "transfer" },
].map((g) => ({ label: g.label, items: CATEGORIES.filter((c) => c.scope === g.scope).map((c) => ({ id: c.id, label: c.label })) }));

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const MONTH_LABEL = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const SHORT_ACCOUNT: Record<string, string> = { "eurobank-business": "Eurobank business", "eurobank-personal": "Eurobank personal", "revolut-personal": "Revolut" };

/** Build a link that keeps the current filters but changes some. */
function href(sp: Search, patch: Partial<Search>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) q.set(k, v);
  q.delete("limit");
  const s = q.toString();
  return `/transactions${s ? `?${s}` : ""}`;
}

export default async function Transactions({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const review = sp.review === "1";
  const limit = Math.max(1, Math.min(5000, Math.floor(Number(sp.limit)) || 300));
  const db = getDb();
  const documents=receipts();
  const where: string[] = [];
  const params: unknown[] = [];
  if (sp.focus && /^\d+$/.test(sp.focus)) { where.push("t.id = ?"); params.push(Number(sp.focus)); }
  if (review) where.push("t.needs_review = 1");
  if (sp.account) { where.push("t.account_id = ?"); params.push(sp.account); }
  if (sp.m && /^\d{4}-\d{2}$/.test(sp.m)) { where.push("t.date BETWEEN ? AND ?"); params.push(`${sp.m}-01`, `${sp.m}-31`); }
  if (sp.y && /^\d{4}$/.test(sp.y)) { where.push("t.date BETWEEN ? AND ?"); params.push(`${sp.y}-01-01`, `${sp.y}-12-31`); }
  if (sp.scope) { where.push("t.scope = ?"); params.push(sp.scope); }
  if (sp.category) { where.push(sp.category === "uncategorised" ? "t.category IS NULL" : "t.category = ?"); if (sp.category !== "uncategorised") params.push(sp.category); }
  if (sp.q) { where.push("(t.description LIKE ? OR COALESCE(t.note,'') LIKE ? OR printf('%.2f', abs(t.amount_cents)/100.0) LIKE ?)"); params.push(`%${sp.q}%`, `%${sp.q}%`, `%${sp.q.replace(",", ".")}%`); }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";

  const totals = db.prepare(`
    SELECT COUNT(*) n,
      COALESCE(SUM(CASE WHEN amount_cents > 0 AND scope != 'transfer' THEN amount_cents END),0) inc,
      COALESCE(SUM(CASE WHEN amount_cents < 0 AND scope != 'transfer' THEN amount_cents END),0) out
    FROM transactions t ${whereSql}
  `).get(...params) as { n: number; inc: number; out: number };
  const rows = db.prepare(`
    SELECT t.*, a.name account, a.scope account_scope FROM transactions t JOIN accounts a ON a.id = t.account_id
    ${whereSql} ORDER BY t.date DESC, t.id DESC LIMIT ?
  `).all(...params, limit) as Row[];
  const accounts = db.prepare("SELECT id, name FROM accounts ORDER BY name").all() as { id: string; name: string }[];
  const months = (db.prepare("SELECT DISTINCT substr(date,1,7) m FROM transactions ORDER BY m DESC").all() as { m: string }[]).map((r) => r.m);
  const reviewCount = (db.prepare("SELECT COUNT(*) n FROM transactions WHERE needs_review = 1").get() as { n: number }).n;
  const filtered = Boolean(sp.account || sp.m || sp.y || sp.scope || sp.category || sp.q || sp.focus);
  const evidenceGroups = review && !filtered ? [
    { title: "PayPal purchase details", help: "The bank names PayPal rather than the shop. A PayPal activity export can identify these together.", matches: (r: Row) => /^PAYPAL/.test(r.description) },
    { title: "IRIS recipients", help: "A payment confirmation or invoice needs to identify the recipient and what was purchased.", matches: (r: Row) => /^IRIS/.test(r.description) },
    { title: "Employer allowance details", help: "The salary certificate or employer statement needs to explain REMOTE payments.", matches: (r: Row) => /^REMOTE/.test(r.description) },
    { title: "Merchant names need evidence", help: "The bank abbreviated these names. They remain unconfirmed; their purpose cannot be established from an amount alone.", matches: (r: Row) => !/^(PAYPAL|IRIS|REMOTE)/.test(r.description) },
  ].map(g => ({...g, entries: rows.filter(g.matches)})).filter(g => g.entries.length) : [];
  const batches = review ? repeatShops() : [];

  // Group rows by day, with each day's net (transfers excluded).
  const days: { date: string; net: number; rows: Row[] }[] = [];
  for (const r of rows) {
    const d = days.at(-1);
    const net = r.scope === "transfer" ? 0 : r.amount_cents;
    if (d && d.date === r.date) { d.rows.push(r); d.net += net; } else days.push({ date: r.date, net, rows: [r] });
  }

  return (
    <div className={`tx-page${review ? " reviewing" : ""}`}>
      <header className="tx-head">
        <div>
          <h1 className="display tx-title">{review ? "To review" : "Transactions"}</h1>
          <p className="tx-sum">
            <b>{totals.n.toLocaleString("el-GR")}</b> {totals.n === 1 ? "transaction" : "transactions"}
            {totals.n > 0 && <> · in <b className="in">{formatCents(totals.inc)}</b> · out <b>{formatCents(-totals.out)}</b></>}
            <span className="muted"> · transfers between your accounts not counted</span>
          </p>
        </div>
        <nav className="seg" aria-label="View">
          <Link href={href(sp, { review: undefined })} aria-current={!review ? "page" : undefined}>All</Link>
          <Link href={href(sp, { review: "1" })} aria-current={review ? "page" : undefined}>To review{reviewCount > 0 && <span className="seg-count">{reviewCount}</span>}</Link>
        </nav>
      </header>

      {sp.focus && <p className="notice">Showing the transaction you selected. <Link href="/transactions">Browse all transactions</Link></p>}

      <AutoFilters>
        {review && <input type="hidden" name="review" value="1" />}
        <input type="search" name="q" defaultValue={sp.q ?? ""} placeholder="Search shop, note or amount…" aria-label="Search" className="tx-search" />
        <button type="submit">Search</button>
        <select name="m" defaultValue={sp.m ?? ""} aria-label="Month">
          <option value="">Every month</option>
          {months.map((m) => <option key={m} value={m}>{MONTH_LABEL.format(new Date(m + "-01T00:00:00Z"))}</option>)}
        </select>
        <select name="account" defaultValue={sp.account ?? ""} aria-label="Account">
          <option value="">All accounts</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{SHORT_ACCOUNT[a.id] ?? a.name}</option>)}
        </select>
        <select name="scope" defaultValue={sp.scope ?? ""} aria-label="Personal or business">
          <option value="">Personal & business</option>
          <option value="personal">Personal</option>
          <option value="business">Business</option>
          <option value="transfer">Between my accounts</option>
          <option value="unknown">Not sorted</option>
        </select>
        <select name="category" defaultValue={sp.category ?? ""} aria-label="Category">
          <option value="">Every category</option>
          <option value="uncategorised">No category yet</option>
          {OPTIONS.map((g) => (
            <optgroup key={g.label} label={g.label}>{g.items.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
          ))}
        </select>
        {sp.y && <input type="hidden" name="y" value={sp.y} />}
        {filtered && <Link href={review ? "/transactions?review=1" : "/transactions"} className="tx-clear">Clear filters</Link>}
      </AutoFilters>


      {batches.length > 0 && <section className="review-batches" aria-labelledby="batches-title">
        <div className="review-batches-head">
          <h2 id="batches-title">Repeat shops</h2>
          <p>Confirming a shop sorts all its payments listed here and stops new ones from asking again.</p>
        </div>
        {batches.map((b) => <form key={b.id} action={confirmMerchant} className="batch-row">
          <input type="hidden" name="id" value={b.id} />
          <span className="batch-count">{b.count}</span>
          <span className="batch-text"><b>{b.title}</b><small>{CATEGORY_BY_ID.get(b.category)?.label} · {formatCents(b.total)}</small></span>
          <SubmitButton className="ok-btn" pendingLabel="Confirming…">Confirm all {b.count}</SubmitButton>
        </form>)}
      </section>}


      {rows.length === 0 ? (
        review && !filtered ? (
          <div className="tx-empty">
            <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" /><path d="M15 24.5l6 6 12-13" /></svg>
            <p className="display-sm">Everything is sorted.</p>
            <p className="muted">New transactions land here only when the rules aren&apos;t sure.</p>
          </div>
        ) : (
          <p className="muted tx-none">Nothing matches these filters. <Link href={review ? "/transactions?review=1" : "/transactions"}>Clear them</Link></p>
        )
      ) : (
        <div className="tx-days">
          {days.map((d) => (
            <section key={d.date} className="tx-day">
              <h2 className="tx-day-head">
                <span>{DAY.format(new Date(d.date + "T00:00:00Z"))}</span>
                <span className={`tx-day-net ${d.net > 0 ? "in" : ""}`}>{d.net !== 0 && formatCents(d.net)}</span>
              </h2>
              <ul>
                {d.rows.map((r) => {
                  const cat = r.category ? CATEGORY_BY_ID.get(r.category) : null;
                  const { title, detail } = prettyDescription(r.description);
                  const key = merchantKey(r.description);
                  const by = r.rule_id === "invoice-match" ? "matched to an invoice" : r.rule_id ? "rule" : r.note?.includes("Sorted by Claude") ? "Claude's guess" : r.needs_review ? null : "you";
                  return (
                    <li id={`transaction-${r.id}`} key={r.id} className={`tx${r.needs_review ? " review" : ""}${r.scope === "transfer" ? " transfer" : ""}`}>
                      <div className="tx-main">
                        <div className="tx-title-line">
                          {r.needs_review === 1 && <span className="dot" title="Needs review" />}
                          <span className="tx-merchant" title={r.description}>{title}</span>
                        </div>
                        <div className="tx-meta">
                          <span>{SHORT_ACCOUNT[r.account_id] ?? r.account}</span>
                          {detail && <span className="clip1">{detail}</span>}
                          {cat && <span className={`scope-tag ${cat.scope}`}>{cat.scope === "transfer" ? "not counted" : cat.scope}</span>}
                          {by && <span>sorted by {by}</span>}
                          {r.invoice_id && <Link href={`/invoices/${r.invoice_id}`}>invoice</Link>}
                        </div>
                        {r.note && !r.note.startsWith("Sorted by Claude") && <div className="tx-note">{r.note}</div>}
                        {documents.filter(doc=>doc.transactionId===r.id).map(doc=><div key={doc.id}><a href={'/api/receipts?id='+doc.id}>Receipt: {doc.filename}</a></div>)}
                      </div>
                      <div className="tx-cat">
                        <CategoryPicker action={categoriseTransaction} id={r.id} value={r.category} merchant={key} options={OPTIONS} />
                        {r.needs_review === 1 && (
                          <div className="tx-actions">
                            {r.category && (
                              <form action={confirmTransaction}><input type="hidden" name="id" value={r.id} /><SubmitButton className="ok-btn" pendingLabel="Confirming…">Looks right</SubmitButton></form>
                            )}
                            <form action={askAccountantAbout}><input type="hidden" name="id" value={r.id} /><SubmitButton className="ghost" pendingLabel="Adding…">Ask accountant</SubmitButton></form>
                          </div>
                        )}
                      </div>
                      <div className={`tx-amt ${r.amount_cents > 0 ? "in" : ""}`}>{r.amount_cents > 0 ? "+" : ""}{formatCents(r.amount_cents)}</div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {totals.n > rows.length && (
            <p className="tx-more">
              Showing the latest {rows.length} of {totals.n.toLocaleString("el-GR")}.{" "}
              <Link href={`${href(sp, {})}${href(sp, {}).includes("?") ? "&" : "?"}limit=${limit + 300}`} scroll={false}>Show 300 more</Link>
            </p>
          )}
        </div>
      )}

      {evidenceGroups.length > 0 && <details className="task-details review-evidence">
        <summary>Why some payments can&apos;t be confirmed yet</summary>
        <p className="muted">Classification does not confirm tax eligibility. Keep unidentifiable payments unconfirmed until supporting evidence is available.</p>
        {evidenceGroups.map(g => <div key={g.title} className="evidence-group"><h3>{g.title} · {g.entries.length}</h3><p className="muted">{g.help}</p><ul>{[...new Set(g.entries.map(r=>r.description))].map(description=><li key={description}><Link href={href(sp,{q:description})}>{prettyDescription(description).title}</Link> · {g.entries.filter(r=>r.description===description).length}</li>)}</ul></div>)}
      </details>}
      {review && <details className="task-details" id="import-sorting" open={Boolean(sp.sorted || sp.sortError)}>
        <summary>Import sorted categories</summary>
        {sp.sortError && <div role="alert" className="notice bad">{sp.sortError}</div>}
        {sp.sorted && <div role="status" className="notice ok">Sorted {sp.sorted} transactions.{Number(sp.sortedSkipped) > 0 && ` ${sp.sortedSkipped} skipped because they already had a category.`}</div>}
        <form action={uploadSortedCategories} className="row" style={{ marginTop: 12 }}>
          <label>Sorting file <input type="file" name="file" accept=".json,application/json" required /></label>
          <SubmitButton pendingLabel="Sorting…">Import</SubmitButton>
        </form>
        <p className="tiny muted">Fills in only transactions that have no category yet. Anything you sorted yourself stays as it is.</p>
      </details>}

    </div>
  );
}

/**
 * Shops a rule already recognised (Uber, OASA…) with two or more payments in review under one category,
 * where confirming the shop would change exactly those payments. Guesses stay one at a time on purpose.
 */
function repeatShops() {
  const pending = getDb().prepare("SELECT id, description, amount_cents, category FROM transactions WHERE needs_review = 1 AND category IS NOT NULL AND rule_id IS NOT NULL AND rule_id != 'invoice-match' ORDER BY date DESC")
    .all() as { id: number; description: string; amount_cents: number; category: string }[];
  const groups = new Map<string, { rule: NonNullable<ReturnType<typeof merchantRuleFor>>; rows: typeof pending }>();
  for (const r of pending) {
    const rule = merchantRuleFor(r.description, r.amount_cents, r.category);
    if (!rule) continue;
    const key = `${rule.id}:${rule.category}`;
    const group = groups.get(key) ?? { rule, rows: [] };
    group.rows.push(r);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter(({ rule, rows }) => {
      if (rows.length < 2) return false;
      const ids = new Set(rows.map((r) => r.id));
      return rowsForMerchantRule(rule).every((c) => ids.has(c.id) || (c.category === rule.category && !c.needs_review));
    })
    .map(({ rule, rows }) => ({ id: rows[0].id, title: prettyDescription(rows[0].description).title, category: rule.category, count: rows.length, total: rows.reduce((s, r) => s + r.amount_cents, 0) }))
    .sort((a, b) => b.count - a.count);
}
