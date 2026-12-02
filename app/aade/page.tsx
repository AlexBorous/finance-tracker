import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { periodLabel } from "@/lib/invoices";
import { CATEGORIES, CATEGORY_BY_ID } from "@/lib/categories";
import { INV_TYPE_LABEL, isCredit, myDataConfigured, myDataEnv } from "@/lib/mydata";
import { businessPurchaseHighlights, monthEnd, myDataReceived, vatFor } from "@/lib/stats";
import { nameVendor, syncMyDataNow } from "../actions";
import { TaxHealth, TaxPlanner } from "../tax-planner";
import { PageHeader } from "../ui";
import { WorkspaceViews } from "../workspace-views";
import { TaxForecastPanel } from "../tax-forecast";
import { VatWorkspace } from "../vat-workspace";
import { vatSnapshot } from "@/lib/vat-ledger";
import { SubmitButton } from "../feedback";

interface Doc {
  mark: string; direction: string; issuer_afm: string; counterpart_afm: string | null; issue_date: string; series: string | null; number: string | null;
  inv_type: string; net_cents: number; vat_cents: number; withheld_cents: number; gross_cents: number; cancelled: number;
  invoice_id: number | null; transaction_id: number | null; vendor_name: string | null; vendor_category: string | null; vendor_vat_treatment: string | null; client_name: string | null; tx_desc: string | null; tx_date: string | null;
}

const MONTH_SHORT = ["Ιαν", "Φεβ", "Μάρ", "Απρ", "Μάι", "Ιούν", "Ιούλ", "Αύγ", "Σεπ", "Οκτ", "Νοέ", "Δεκ"];
const BUSINESS_EXPENSE = CATEGORIES.filter((c) => c.scope === "business" && c.kind === "expense");
const PERSONAL = CATEGORIES.filter((c) => c.scope === "personal" && c.kind === "expense");

export default async function Aade({ searchParams }: { searchParams: Promise<{ m?: string; y?: string; ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const configured = myDataConfigured();
  const db = getDb();
  const validYear = Boolean(sp.y && /^\d{4}$/.test(sp.y) && Number(sp.y) >= 2020 && Number(sp.y) <= 2100);
  const validMonth = Boolean(sp.m && /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/.test(sp.m) && Number(sp.m.slice(0, 4)) >= 2020);
  const yearView = validYear || !validMonth;
  const month = validMonth ? sp.m! : validYear ? `${sp.y}-01` : new Date().toISOString().slice(0, 7);
  const year = validYear ? sp.y! : month.slice(0, 4);
  const from = yearView ? `${year}-01-01` : `${month}-01`;
  const to = yearView ? `${year}-12-31` : monthEnd(month);
  const thisMonth = new Date().toISOString().slice(0, 7);
  // Per-month rows for the year view (VAT logic is the same as the month view).
  const perMonth = yearView
    ? Array.from({ length: 12 }, (_, i) => {
        const m = `${year}-${String(i + 1).padStart(2, "0")}`;
        const r = myDataReceived(`${m}-01`, monthEnd(m));
        const v = vatFor(`${m}-01`, monthEnd(m));
        const iss = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -net_cents ELSE net_cents END),0) net, COALESCE(SUM(CASE WHEN inv_type LIKE '5.%' THEN -withheld_cents ELSE withheld_cents END),0) wh FROM mydata_docs WHERE direction='transmitted' AND cancelled=0 AND issue_date BETWEEN ? AND ?`).get(`${m}-01`, monthEnd(m)) as { n: number; net: number; wh: number };
        return { m, r, v, iss };
      }).filter((x) => x.m <= thisMonth)
    : [];
  const issuedY = perMonth.reduce((a, x) => ({ n: a.n + x.iss.n, net: a.net + x.iss.net, wh: a.wh + x.iss.wh }), { n: 0, net: 0, wh: 0 });
  const sync = db.prepare("SELECT last_at, last_error FROM mydata_sync WHERE id = 1").get() as { last_at: string | null; last_error: string | null } | undefined;
  const docs = db.prepare(`
    SELECT d.*, v.name vendor_name, v.category vendor_category, v.vat_treatment vendor_vat_treatment, c.name client_name, t.description tx_desc, t.date tx_date
    FROM mydata_docs d
    LEFT JOIN mydata_vendors v ON v.afm = d.issuer_afm
    LEFT JOIN clients c ON c.afm = d.counterpart_afm
    LEFT JOIN transactions t ON t.id = d.transaction_id
    WHERE d.issue_date BETWEEN ? AND ? ORDER BY d.issue_date DESC
  `).all(from, to) as Doc[];
  const received = docs.filter((d) => d.direction === "received");
  const vendors = [...received.reduce((map, d) => {
    const v = map.get(d.issuer_afm) ?? { afm: d.issuer_afm, name: d.vendor_name, category: d.vendor_category, vatTreatment: d.vendor_vat_treatment, count: 0, net: 0, vat: 0, gross: 0, last: d.issue_date };
    const s = isCredit(d.inv_type) ? -1 : 1;
    if (!d.cancelled) { v.count++; v.net += s * d.net_cents; v.vat += s * d.vat_cents; v.gross += s * d.gross_cents; }
    map.set(d.issuer_afm, v);
    return map;
  }, new Map<string, { afm: string; name: string | null; category: string | null; vatTreatment: string | null; count: number; net: number; vat: number; gross: number; last: string }>()).values()].sort((a, b) => b.gross - a.gross);
  const issued = docs.filter((d) => d.direction === "transmitted");
  const rec = myDataReceived(from, to);
  const vat = vatFor(from, to);
  const purchases = businessPurchaseHighlights(from,to);
  const totalDocs = (db.prepare("SELECT COUNT(*) n FROM mydata_docs").get() as { n: number }).n;

  const [y, mo] = month.split("-").map(Number);
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  const sign = (d: Doc, c: number) => (isCredit(d.inv_type) ? -c : c);

  return (
    <>
      <div className="row">
        <PageHeader title="Tax & receipts" description="What to reserve, what you’ve spent, and what needs checking." />
        <span className="spacer" />
        {configured && <span className="pill business">myDATA · {myDataEnv() === "prod" ? "connected" : "test server"}</span>}
      </div>
      {sp.ok && <div role="status" className="notice ok">{sp.ok}</div>}
      {sp.error && <div role="alert" className="notice bad">{sp.error}</div>}

      <form className="row period-picker" action="/aade">
        <label htmlFor="planning-year">Year</label>
        <input id="planning-year" name="y" type="number" min="2020" max="2100" defaultValue={year} required />
        <button>View</button>
      </form>
      <WorkspaceViews key={`${year}-${month}-${yearView}`} initial={sp.m ? "records" : "vat"} panels={[
        { id: "vat", label: "Year estimate", content: <><TaxForecastPanel year={Number(year)} /><details className="task-details"><summary>myDATA VAT worksheet (before payment reconciliation)</summary><VatWorkspace key={`${from}-${to}`} snapshot={vatSnapshot(from,to)} label={yearView ? year : periodLabel(month)} /></details></> },
        { id: "receipts", label: "Personal receipts", content: <TaxPlanner year={Number(year)} /> },
        { id: "checks", label: "Checks", content: <TaxHealth year={Number(year)} /> },
        { id: "records", label: "Invoices", content: <section id="mydata-records">
      <h2>myDATA invoice records</h2>
      <p className="sub">Invoices issued to or by your ΑΦΜ.</p>
      {purchases.length > 0 && <div className="purchase-records">{purchases.map((p)=><div key={p.category}><span><b>{p.category==='vehicle_lease'?'Business car lease':p.category==='vehicle_running'?'Business car fuel':'Work equipment & furniture'}</b><small>{p.count} invoices · full purchase value recorded</small></span><strong>{formatCents(p.gross)}</strong></div>)}<details className="quiet-help"><summary>Cost, VAT and depreciation</summary><p>Business classification records the full purchase value. Recoverable VAT is separate from the expense cost. Passenger-car lease VAT is excluded unless a specific statutory exception applies. Equipment depreciation is reviewed separately; recording a purchase is not a claim that the entire amount is deductible this year.</p></details></div>}
      {!configured && (
        <details className="panel setup" open={totalDocs === 0}>
          <summary>Connect myDATA to read or refresh records</summary>
          <h3>One-time setup (about 5 minutes)</h3>
          <ol className="steps">
            <li>
              <b>Sign in to myAADE</b> at <a href="https://www.aade.gr/myaade" target="_blank" rel="noreferrer">aade.gr/myaade</a> with your Taxisnet codes.
            </li>
            <li>
              Open <b>Εφαρμογές → myDATA</b>, then <b>Εγγραφή στο myDATA REST API</b>. Choose <b>Νέα εγγραφή χρήστη</b>, pick a username (e.g. <code>my-tracker</code>) and your email.
              This creates an API user for reading. It doesn&apos;t change how you issue invoices in timologio.
            </li>
            <li>AADE shows a <b>Subscription Key</b> (a long code). Copy it together with the username.</li>
            <li>
              Open <code>finance-tracker/.env.local</code> in a text editor and fill these three lines yourself. I never type your keys.
              <pre>{`MYDATA_USER_ID=the-username-you-chose
MYDATA_SUBSCRIPTION_KEY=the-long-key
MYDATA_ENV=prod`}</pre>
            </li>
            <li>Restart the app (<code>pnpm dev</code>) and come back here. One click then reads the whole year, and the nightly job keeps it fresh.</li>
          </ol>
          <p className="muted tiny">
            What you&apos;ll get: every invoice billed to your ΑΦΜ (Cosmote, Nova, ΔΕΗ, hardware shops when you give your ΑΦΜ, the accountant...), with its VAT, so the VAT estimate on the
            overview shows provisional input VAT to review. Your own invoices get their MARK filled in automatically.
          </p>
        </details>
      )}
      {(configured || totalDocs > 0) && (
        <>
          {!configured && <p className="notice">Showing saved myDATA records. Connect myDATA above to refresh them.</p>}
          {configured && <form action={syncMyDataNow} className="row panel-row">
            <input type="hidden" name="from" value={`${month.slice(0, 4)}-01-01`} />
            <SubmitButton className="primary" pendingLabel="Reading myDATA…">Read {month.slice(0, 4)} from myDATA</SubmitButton>
            <span className="muted tiny">
              {sync?.last_at ? `Last read ${sync.last_at.replace("T", " ").slice(0, 16)} UTC · ${totalDocs} documents stored` : "Not read yet"}
              {sync?.last_error && <span className="bad"> · last attempt failed: {sync.last_error.slice(0, 160)}</span>}
            </span>
          </form>}

          <div className="row" style={{ marginTop: 22 }}>
            <h2 style={{ margin: 0 }}>{yearView ? year : periodLabel(month)}</h2>
            <nav className="seg" aria-label="Period">
              <Link href={`/aade?m=${yearView ? (year === thisMonth.slice(0, 4) ? thisMonth : `${year}-12`) : month}`} aria-current={!yearView ? "page" : undefined}>Month</Link>
              <Link href={`/aade?y=${year}`} aria-current={yearView ? "page" : undefined}>Year</Link>
            </nav>
            <span className="spacer" />
            {yearView ? (
              <>
                <Link href={`/aade?y=${Number(year) - 1}`}>← {Number(year) - 1}</Link>
                <Link href={`/aade?y=${Number(year) + 1}`}>{Number(year) + 1} →</Link>
              </>
            ) : (
              <>
                <Link href={`/aade?m=${prev}`}>← {prev}</Link>
                <Link href={`/aade?m=${next}`}>{next} →</Link>
              </>
            )}
          </div>
          <dl className="strip" style={{ marginTop: 12 }}>
            <div><dt>Billed to you</dt><dd>{rec.count}</dd><span>documents in myDATA</span></div>
            <div><dt>Expenses, net</dt><dd>{formatCents(rec.net)}</dd><span>gross {formatCents(rec.gross)}</span></div>
            <div><dt>Input VAT</dt><dd>{formatCents(rec.vat)}</dd><span>provisional; eligibility needs review</span></div>
            <div><dt>VAT you charged</dt><dd>{formatCents(vat.out)}</dd><span>on invoices issued {yearView ? "this year" : "this month"}</span></div>
            <div><dt>Recorded VAT difference</dt><dd className={vat.due > 0 ? "" : "in"}>{formatCents(vat.due)}</dd><span>before payments, credits and adjustments</span></div>
          </dl>

          {yearView && (
            <>
              <h2>Month by month</h2>
              <div className="table-wrap">
                <table className="months-table">
                  <thead>
                    <tr><th>Month</th><th className="num">Billed to you</th><th className="num">Expenses net</th><th className="num">Input VAT, provisional</th><th className="num">You issued</th><th className="num">Fees net</th><th className="num">VAT charged</th><th className="num">ΠΦΕ withheld</th><th className="num">VAT difference</th></tr>
                  </thead>
                  <tbody>
                    {perMonth.map(({ m, r, v, iss }) => (
                      <tr key={m}>
                        <td><Link href={`/aade?m=${m}`}>{MONTH_SHORT[Number(m.slice(5)) - 1]}</Link></td>
                        <td className="num">{r.count || <span className="muted">0</span>}</td>
                        <td className="num">{formatCents(r.net)}</td>
                        <td className="num">{formatCents(r.vat)}</td>
                        <td className="num">{iss.n || <span className="muted">0</span>}</td>
                        <td className="num">{formatCents(iss.net)}</td>
                        <td className="num">{formatCents(v.out)}</td>
                        <td className="num">{formatCents(iss.wh)}</td>
                        <td className={`num ${v.due > 0 ? "" : "in"}`}>{formatCents(v.due)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="num">{rec.count}</th><th className="num">{formatCents(rec.net)}</th><th className="num">{formatCents(rec.vat)}</th>
                      <th className="num">{issuedY.n}</th><th className="num">{formatCents(issuedY.net)}</th><th className="num">{formatCents(vat.out)}</th>
                      <th className="num">{formatCents(issuedY.wh)}</th><th className="num">{formatCents(vat.due)}</th>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <h2>Who billed you in {year}</h2>
              <div className="table-wrap aade-table">
                <table>
                  <thead><tr><th>Vendor</th><th className="num">Documents</th><th className="num">Net</th><th className="num">VAT</th><th className="num">Total</th><th>Last</th><th>Name it</th></tr></thead>
                  <tbody>
                    {vendors.map((v) => (
                      <tr key={v.afm}>
                        <td>{v.name ?? <span className="muted">ΑΦΜ {v.afm}</span>}{v.category && <div className="tiny muted">{CATEGORY_BY_ID.get(v.category)?.label}{CATEGORY_BY_ID.get(v.category)?.scope === "business" ? " · business cost included" : " · personal purchase"}</div>}</td>
                        <td className="num">{v.count}</td>
                        <td className="num">{formatCents(v.net)}</td>
                        <td className="num">{formatCents(v.vat)}</td>
                        <td className="num">{formatCents(v.gross)}</td>
                        <td className="nowrap">{v.last}</td>
                        <td>
                          <form action={nameVendor} className="inline">
                            <input type="hidden" name="afm" value={v.afm} />
                            <input name="name" defaultValue={v.name ?? ""} placeholder="e.g. Cosmote" aria-label="Vendor name" size={12} />
                            <select name="category" defaultValue={v.category ?? "other_business"} aria-label="Category">
                              <optgroup label="Business">{BUSINESS_EXPENSE.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                              <optgroup label="Personal">{PERSONAL.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                            </select>
                            <VatChoice value={v.vatTreatment} />
                            <SubmitButton>Save vendor</SubmitButton>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {!yearView && <h2>Billed to you</h2>}
          {yearView ? null : received.length === 0 ? (
            <p className="muted">No invoices to your ΑΦΜ this month. Retail receipts only show up here when you give your ΑΦΜ at the till.</p>
          ) : (
            <div className="table-wrap aade-table">
              <table>
                <thead><tr><th>Date</th><th>From</th><th>Document</th><th className="num">Net</th><th className="num">VAT</th><th className="num">Total</th><th>Paid with</th><th>Name it</th></tr></thead>
                <tbody>
                  {received.map((d) => (
                    <tr id={`document-${d.mark}`} key={d.mark} className={d.cancelled ? "muted" : ""}>
                      <td>{d.issue_date}</td>
                      <td>{d.vendor_name ?? <span className="muted">ΑΦΜ {d.issuer_afm}</span>}{d.vendor_category && <div className="tiny muted">{CATEGORY_BY_ID.get(d.vendor_category)?.label}{CATEGORY_BY_ID.get(d.vendor_category)?.scope === "business" ? " · business cost included" : ""}</div>}</td>
                      <td className="clip">{INV_TYPE_LABEL[d.inv_type] ?? d.inv_type} {d.series ? `${d.series}/` : ""}{d.number}{d.cancelled ? " · cancelled" : ""}</td>
                      <td className="num">{formatCents(sign(d, d.net_cents))}</td>
                      <td className="num">{formatCents(sign(d, d.vat_cents))}</td>
                      <td className="num">{formatCents(sign(d, d.gross_cents))}</td>
                      <td className="clip">{d.tx_desc ? <>{d.tx_date} · {d.tx_desc}</> : <span className="muted">no matching payment</span>}</td>
                      <td>
                        <form action={nameVendor} className="inline">
                          <input type="hidden" name="afm" value={d.issuer_afm} />
                          <input name="name" defaultValue={d.vendor_name ?? ""} placeholder="e.g. Cosmote" aria-label="Vendor name" size={12} />
                          <select name="category" defaultValue={d.vendor_category ?? "other_business"} aria-label="Category">
                            <optgroup label="Business">{BUSINESS_EXPENSE.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                            <optgroup label="Personal">{PERSONAL.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
                          </select>
                          <VatChoice value={d.vendor_vat_treatment} />
                          <SubmitButton>Save vendor</SubmitButton>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2>You issued</h2>
          {issued.length === 0 ? (
            <p className="muted">No invoices issued by you {yearView ? "this year" : "this month"} in myDATA.</p>
          ) : (
            <div className="table-wrap aade-table">
              <table>
                <thead><tr><th>Date</th><th>To</th><th>No.</th><th>MARK</th><th className="num">Net</th><th className="num">VAT</th><th className="num">Withheld</th><th>In the tracker</th></tr></thead>
                <tbody>
                  {issued.map((d) => (
                    <tr id={`document-${d.mark}`} key={d.mark} className={d.cancelled ? "muted" : ""}>
                      <td>{d.issue_date}</td>
                      <td>{d.client_name ?? <span className="muted">ΑΦΜ {d.counterpart_afm}</span>}</td>
                      <td>{d.series ? `${d.series}/` : ""}{d.number}</td>
                      <td><code>{d.mark}</code></td>
                      <td className="num">{formatCents(sign(d, d.net_cents))}</td>
                      <td className="num">{formatCents(sign(d, d.vat_cents))}</td>
                      <td className="num">{formatCents(sign(d, d.withheld_cents))}</td>
                      <td>{d.invoice_id ? <Link href={`/invoices/${d.invoice_id}`}>Invoice #{d.invoice_id}</Link> : <span className="pill warn">counted from myDATA</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      </section> },
      ]} />
    </>
  );
}

function VatChoice({value}:{value:string|null}) {
  return <select name="vat_treatment" aria-label="VAT recovery, separate from business expense" defaultValue={value??"review"}><option value="review">VAT only: check invoice</option><option value="deductible">VAT: recoverable</option><option value="blocked">VAT: included in expense</option></select>;
}
