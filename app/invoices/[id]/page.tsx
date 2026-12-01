import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { getSettings } from "@/lib/config";
import { formatCents } from "@/lib/money";
import { periodLabel, type Client, type Invoice } from "@/lib/invoices";
import { markInvoiceIssued, reopenAsDraft, updateDraftAmount } from "../../actions";
import { athensDate } from "@/lib/tax-plan";
import { PageHeader, SectionLinks } from "../../ui";
import { CopyButton, SubmitButton } from "../../feedback";

const n2 = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const elDate = (iso: string) => iso.split("-").reverse().join("/");

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const db = getDb();
  const inv = db.prepare("SELECT * FROM invoices WHERE id = ?").get(Number(id)) as Invoice | undefined;
  if (!inv) notFound();
  const c = db.prepare("SELECT * FROM clients WHERE id = ?").get(inv.client_id) as Client;
  const payment = db.prepare("SELECT date, amount_cents, note FROM transactions WHERE invoice_id = ?").get(inv.id) as { date: string; amount_cents: number; note: string | null } | undefined;
  const s = getSettings();
  const vatPct = Math.round(c.vat_rate * 100);
  const whPct = Math.round(c.withholding_rate * 100);
  const today = athensDate();
  const issueDatePassed = inv.status === "draft" && inv.issue_date < today;
  const lastNo = db.prepare("SELECT MAX(CAST(number AS INTEGER)) n FROM invoices WHERE number IS NOT NULL").get() as { n: number | null };

  // In the order you meet them in timologio.
  const fields: [string, string][] = [
    ["Τύπος παραστατικού", "2.1 Τιμολόγιο Παροχής Υπηρεσιών"],
    ["Σειρά", s.invoice_series || "—"],
    ...(inv.status === "draft" && lastNo.n ? [["Α.Α. (αναμενόμενος)", String(lastNo.n + 1)] as [string, string]] : []),
    ["Ημερομηνία έκδοσης", elDate(inv.issue_date)],
    ["ΑΦΜ πελάτη", c.afm],
    ["Επωνυμία (συμπληρώνεται από ΑΦΜ)", c.name],
    ["Κωδ. είδους", c.item_code ?? "—"],
    ["Περιγραφή γραμμής", inv.line_description],
    ["Ποσότητα", "1"],
    ["Καθαρή αξία", n2(inv.net_cents)],
    ["Κατηγορία ΦΠΑ", `${vatPct}%`],
    ["Ποσό ΦΠΑ (έλεγχος)", n2(inv.vat_cents)],
    ["Χαρακτηρισμός εσόδου", "category1_3 · Έσοδα από παροχή υπηρεσιών (E3_561_001 — confirm with accountant)"],
    ["Παρακράτηση φόρου", inv.withholding_cents ? `${c.withholding_label ?? `${whPct}%`} → ${n2(inv.withholding_cents)}` : "Καμία"],
    ["Τρόπος πληρωμής", "Επαγγελματικός λογαριασμός πληρωμών ημεδαπής"],
    ["Παρατηρήσεις", inv.remarks ?? "—"],
    ...(s.owner.iban_for_invoices ? [["IBAN", s.owner.iban_for_invoices] as [string, string]] : []),
    ["Σύνολο τιμολογίου (έλεγχος)", n2(inv.total_cents)],
    ["Πληρωτέο (έλεγχος)", n2(inv.payable_cents)],
  ];

  return (
    <>
      <p className="no-print"><Link href="/invoices">← Invoices</Link></p>
      <PageHeader title={`${c.name} · ${periodLabel(inv.period)}`} description={inv.status === "draft" ? "Check the draft, copy the fields to timologio, then record its MARK." : "Invoice amounts, payment status and the fields recorded for timologio."} />
      <SectionLinks links={inv.status === "draft" ? [{ href: "#check-draft", label: "Check draft" }, { href: "#invoice-fields", label: "Copy invoice fields" }, { href: "#record-mark", label: "Record MARK" }] : [{ href: "#invoice-fields", label: "Invoice fields" }]} />
      <p className="sub">
        Status <b>{inv.status}</b>
        {inv.mark && <> · MARK <code>{inv.mark}</code></>}
        {inv.number && <> · No. {inv.number}</>}
        {" "}· due {inv.due_date}
      </p>
      {error && <div role="alert" className="notice bad">{error}</div>}
      {issueDatePassed && !error && <div role="alert" className="notice bad">The planned issue date, {elDate(inv.issue_date)}, has passed. <a href="#check-draft">Set the date you&apos;ll issue it</a> before copying the fields.</div>}

      <div className="grid" style={{ marginBottom: 20 }}>
        <div className="card"><div className="label">Net</div><div className="value">{formatCents(inv.net_cents)}</div></div>
        <div className="card"><div className="label">VAT {vatPct}%</div><div className="value">{formatCents(inv.vat_cents)}</div></div>
        <div className="card"><div className="label">Withheld ΠΦΕ</div><div className="value">{formatCents(-inv.withholding_cents)}</div></div>
        <div className="card"><div className="label">Expected in the bank</div><div className="value in">{formatCents(inv.payable_cents)}</div>
          <div className="hint">{payment ? <>Received {payment.date}: {formatCents(payment.amount_cents)}</> : "Not received yet"}</div></div>
      </div>
      {payment?.note && <div className="notice">{payment.note}</div>}
      {inv.status === "issued" && (
        <form action={reopenAsDraft} className="row no-print" style={{ marginBottom: 20 }}>
          <input type="hidden" name="id" value={inv.id} />
          <SubmitButton pendingLabel="Reopening…">Back to draft</SubmitButton>
          <span className="tiny muted">Only if the MARK or date was recorded by mistake. It clears them so you can record the right ones.</span>
        </form>
      )}

      {inv.status === "draft" && (
        <>
          <h2 id="check-draft">1 · Check the draft</h2>
          <form action={updateDraftAmount} className="card" style={{ display: "grid", gap: 10 }}>
            <input type="hidden" name="id" value={inv.id} />
            <label>Description<br /><input name="line_description" defaultValue={inv.line_description} style={{ width: "100%" }} /></label>
            {c.hourly_rate_cents ? (
              <label>Hours worked<br /><input name="hours" required inputMode="decimal" defaultValue={inv.hours ?? +(inv.net_cents / c.hourly_rate_cents).toFixed(2)} aria-describedby="rate-note" />
                <small id="rate-note" className="muted" style={{ display: "block", marginTop: 4 }}>At {formatCents(c.hourly_rate_cents)} per hour. Saved net: {formatCents(inv.net_cents)}.</small></label>
            ) : (
              <>
                {c.amount_varies === 1 && !c.net_schedule && <p className="muted" style={{ margin: 0 }}>This client&apos;s amount changes month to month. The draft starts from last month&apos;s net.</p>}
                <label>Net amount (€)<br /><input name="net" required defaultValue={(inv.net_cents / 100).toFixed(2)} inputMode="decimal" /></label>
              </>
            )}
            <label>Issue date<br /><input type="date" name="issue_date" required defaultValue={inv.issue_date} /></label>
            <div><SubmitButton pendingLabel="Saving…">Save and recalculate</SubmitButton></div>
          </form>

          <h2>2 · Type these into timologio</h2>
          <p className="muted">
            Open timologio from <a href="https://www.aade.gr" target="_blank" rel="noreferrer">myAADE</a>, sign in, and create a new invoice. Click a value to select it for copying.
          </p>
        </>
      )}
      <div id="invoice-fields" className="no-print" style={{ marginBottom: 12 }}><CopyButton text={fields.map(([label,value]) => `${label}: ${value}`).join("\n")} label="Copy all invoice fields" /></div>
      <div className="card fields" style={{ padding: 0 }}>
        {fields.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <div>{k}</div>
            <div><code>{v}</code></div>
          </div>
        ))}
      </div>

      {inv.status === "draft" && (
        <>
          <h2 id="record-mark">3 · Paste back what timologio gives you</h2>
          <form action={markInvoiceIssued} className="card" style={{ display: "grid", gap: 10, maxWidth: 520 }}>
            <input type="hidden" name="id" value={inv.id} />
            <label>MARK<br /><input name="mark" required inputMode="numeric" placeholder="e.g. 400001234567890" style={{ width: "100%" }} /></label>
            <label>Invoice number<br /><input name="number" placeholder="e.g. 12" /></label>
            <label>Issue date on timologio<br /><input type="date" name="issue_date" required max={today} defaultValue={inv.issue_date > today ? today : inv.issue_date} /></label>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10 }}><input type="checkbox" name="confirm" value="1" required style={{ marginTop: 3, flex: "none" }} />
              <span>I issued this invoice for {periodLabel(inv.period)} with net {formatCents(inv.net_cents)}{inv.hours ? ` (${inv.hours} hours)` : ""} and total {formatCents(inv.total_cents)}.</span></label>
            <div><SubmitButton className="primary" pendingLabel="Recording invoice…">Mark as issued</SubmitButton></div>
          </form>
          <p className="muted">You can also read issued invoices on the <Link href="/aade#mydata-records">AADE page</Link> to fill in the MARK from myDATA.</p>
        </>
      )}
    </>
  );
}
