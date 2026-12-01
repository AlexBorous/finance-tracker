import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { currentBillingPeriod, periodLabel } from "@/lib/invoices";
import { athensDate } from "@/lib/tax-plan";
import { draftInvoices } from "../actions";
import { PageHeader, EmptyState } from "../ui";
import { SubmitButton } from "../feedback";

const STATUS: Record<string, string> = { draft: "warn", issued: "", paid: "business", cancelled: "bad" };
type InvoiceRow = { id: number; name: string; period: string; issue_date: string; due_date: string; total_cents: number; payable_cents: number; status: string; mark: string | null; number: string | null };
export default async function Invoices({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const sp = await searchParams;
  const db = getDb();
  const all = db.prepare(`SELECT i.*, c.name FROM invoices i JOIN clients c ON c.id=i.client_id ORDER BY i.issue_date DESC, i.id DESC`).all() as InvoiceRow[];
  const clients = db.prepare("SELECT COUNT(*) n, MAX(bill_in_arrears) arrears FROM clients WHERE active=1").get() as { n: number; arrears: number | null };
  const thisMonth = currentBillingPeriod(Boolean(clients.arrears));
  const today = athensDate();
  const status = ["draft", "issued", "paid", "overdue", "cancelled"].includes(sp.status ?? "") ? sp.status : "all";
  const matchesStatus = (r: InvoiceRow, filter: string) => filter === "all" || (filter === "overdue" ? r.status === "issued" && r.due_date < today : r.status === filter);
  const query = (sp.q ?? "").trim().slice(0, 160);
  const rows = all.filter((r) => matchesStatus(r, status!) && `${r.name} ${r.number ?? ""} ${r.mark ?? ""} ${r.period}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const unpaid = all.filter((r) => r.status === "issued").reduce((sum, r) => sum + r.payable_cents, 0);
  const overdue = all.filter((r) => matchesStatus(r, "overdue")).reduce((sum, r) => sum + r.payable_cents, 0);
  const tabs = [["all", "All"], ["draft", "Drafts"], ["issued", "Awaiting payment"], ["overdue", "Overdue"], ["paid", "Paid"], ["cancelled", "Cancelled"]];
  return <>
    <PageHeader title="Invoices" description="Prepare a draft, issue it in timologio, then track the payment here." actions={<Link href="/aade">Check myDATA records</Link>} />
    <dl className="strip invoice-strip">
      <div><dt>Ready to prepare</dt><dd>{all.filter((r) => r.status === "draft").length}</dd><span>draft invoices</span></div>
      <div><dt>Awaiting payment</dt><dd>{formatCents(unpaid)}</dd><span>all recorded issued invoices</span></div>
      <div><dt>Overdue</dt><dd className={overdue ? "warnc" : ""}>{formatCents(overdue)}</dd><span>included in awaiting payment</span></div>
    </dl>
    <details className="task-details" open={all.length === 0} id="prepare-invoices">
      <summary>Prepare monthly invoices</summary>
      <form action={draftInvoices} className="row" style={{ marginTop: 12 }}>
        <label>Work period <input type="month" name="period" defaultValue={thisMonth} required /></label>
        <SubmitButton className="primary" pendingLabel="Preparing drafts…" disabled={clients.n === 0}>Prepare drafts for {clients.n} client{clients.n === 1 ? "" : "s"}</SubmitButton>
      </form>
      <p className="tiny muted">Creates local drafts. Issue the legal invoice in AADE’s timologio, then record its MARK here.</p>
    </details>
    <nav className="filter-tabs" aria-label="Invoice status">{tabs.map(([id, label]) => {
      const p = new URLSearchParams(); if (id !== "all") p.set("status", id); if (query) p.set("q", query);
      return <Link key={id} href={`/invoices${p.size ? `?${p}` : ""}`} aria-current={status === id ? "page" : undefined}>{label}<span>{all.filter((r) => matchesStatus(r, id)).length}</span></Link>;
    })}</nav>
    <form method="get" role="search" className="row list-search">
      {status !== "all" && <input type="hidden" name="status" value={status} />}
      <input name="q" type="search" aria-label="Search invoices" placeholder="Client, invoice number, MARK or work month" defaultValue={query} />
      <button>Find invoice</button>{query && <Link href={`/invoices${status !== "all" ? `?status=${status}` : ""}`}>Clear search</Link>}
    </form>
    <p className="tiny muted" role="status">{rows.length} invoice{rows.length === 1 ? "" : "s"}{status !== "all" ? ` · ${tabs.find(([id]) => id === status)?.[1]}` : ""}</p>
    {rows.length === 0 ? <EmptyState title={all.length ? "No invoices match" : "Prepare your first invoices"} description={all.length ? "Change the status or clear the search to see more invoices." : "Choose a work period above to prepare drafts for your active clients."} href={all.length ? "/invoices" : "#prepare-invoices"} action={all.length ? "Show all invoices" : "Prepare drafts"} /> : <div className="table-wrap"><table>
      <caption className="sr-only">Invoices matching the selected status and search</caption>
      <thead><tr><th>Client / invoice</th><th>Work period</th><th>Issued</th><th>Due</th><th className="num">Expected in bank</th><th>Status</th><th>MARK</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id}><td><Link href={`/invoices/${r.id}`}><b>{r.name}</b>{r.number ? ` · ${r.number}` : ` · ${r.status}`}</Link></td><td>{periodLabel(r.period)}</td><td className="nowrap">{r.issue_date}</td><td className="nowrap">{r.due_date}</td><td className="num">{formatCents(r.payable_cents)}</td><td><span className={`pill ${STATUS[r.status]}`}>{r.status}</span>{matchesStatus(r, "overdue") && <span className="pill bad">overdue</span>}</td><td><code>{r.mark ?? "—"}</code></td></tr>)}</tbody>
    </table></div>}
  </>;
}
