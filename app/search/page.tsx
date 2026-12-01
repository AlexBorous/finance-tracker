import Link from "next/link";
import { searchFinance } from "@/lib/search";
import { formatCents } from "@/lib/money";
import { PageHeader, EmptyState, SectionLinks } from "../ui";

export const metadata = { title: "Search · Finance" };
export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const results = searchFinance(q ?? "");
  const groups = [
    { id: "tasks", label: "Tasks & pages", count: results.pages.length },
    { id: "payments", label: "Transactions", count: results.transactions.length },
    { id: "invoices", label: "Invoices", count: results.invoices.length },
    { id: "documents", label: "AADE documents", count: results.documents.length },
    { id: "questions", label: "Accountant", count: results.questions.length },
  ];
  const count = groups.reduce((sum, g) => sum + g.count, 0);
  return <>
    <PageHeader title={results.query ? `Results for “${results.query}”` : "What do you need to do?"} description="Search payments, client names, invoice numbers, MARKs, ΑΦΜs or accountant questions. Try ‘year end’, ‘VAT’ or ‘Revolut’." />
    {results.query && <p className="tiny muted">Showing up to 20 records per section. Search is across all stored years and accounts.</p>}
    <SectionLinks links={groups.filter((g) => g.count > 0).map((g) => ({ href: `#${g.id}`, label: `${g.label} (${g.count})` }))} />
    {count === 0 && <EmptyState title="No matching records" description="Try part of a shop or client name, an invoice number, an ΑΦΜ, or a payment amount such as 25.00." href="/search" action="Browse all tasks" />}
    {results.pages.length > 0 && <section id="tasks"><h2>Tasks & pages</h2><div className="search-results">{results.pages.map((p) => <Link key={p.href} className="search-result" href={p.href}><span><b>{p.label}</b><small>{p.description}</small></span><span aria-hidden="true">↗</span></Link>)}</div></section>}
    {results.transactions.length > 0 && <section id="payments"><h2>Transactions <span className="tiny muted">{results.transactions.length === 20 ? "first 20" : ""}</span></h2><div className="search-results">{results.transactions.map((t) => <Link className="search-result" key={t.id} href={`/transactions?m=${t.date.slice(0,7)}&focus=${t.id}#transaction-${t.id}`}><span><b>{t.description}</b><small>{t.date} · {t.account}</small></span><strong className={t.amount_cents > 0 ? "in" : ""}>{t.currency === "EUR" ? formatCents(t.amount_cents) : `${(t.amount_cents / 100).toFixed(2)} ${t.currency}`}</strong></Link>)}</div></section>}
    {results.invoices.length > 0 && <section id="invoices"><h2>Invoices</h2><div className="search-results">{results.invoices.map((i) => <Link key={i.id} className="search-result" href={`/invoices/${i.id}`}><span><b>{i.name}{i.number ? ` · ${i.number}` : ""}</b><small>{i.issue_date} · {i.status}{i.mark ? ` · MARK ${i.mark}` : ""}</small></span><strong>{formatCents(i.payable_cents)}</strong></Link>)}</div></section>}
    {results.documents.length > 0 && <section id="documents"><h2>AADE documents</h2><div className="search-results">{results.documents.map((d) => <Link className="search-result" key={d.mark} href={`/aade?m=${d.issue_date.slice(0,7)}#document-${d.mark}`}><span><b>{d.vendor_name ?? `ΑΦΜ ${d.direction === "received" ? d.issuer_afm : d.counterpart_afm ?? d.issuer_afm}`}</b><small>{d.issue_date} · {d.direction} · MARK {d.mark}</small></span><span>View document</span></Link>)}</div></section>}
    {results.questions.length > 0 && <section id="questions"><h2>Accountant questions</h2><div className="search-results">{results.questions.map((i) => <Link key={i.id} className="search-result" href={`/audit?focus=${i.id}#question-${i.id}`}><span><b>{i.question}</b><small>{i.answer ?? "Awaiting an answer"}</small></span><span className="pill">{i.status}</span></Link>)}</div></section>}
  </>;
}
