import Link from "next/link";
import { getDb } from "@/lib/db";
import { uploadCsv } from "../actions";
import { PageHeader, SectionLinks } from "../ui";
import { SubmitButton } from "../feedback";

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const accounts = getDb().prepare("SELECT id, name FROM accounts ORDER BY name").all() as { id: string; name: string }[];
  return (
    <>
      <PageHeader title="Import statements" description="Choose the account and upload its CSV statement. Transactions already imported are skipped." actions={<Link href="/connect">Use bank sync instead</Link>} />
      <SectionLinks links={[{ href: "#upload-statement", label: "Upload CSV" }, { href: "#statement-help", label: "Find your bank’s export" }]} />

      {sp.error && <div role="alert" className="notice bad">{sp.error}</div>}
      {sp.ok && (
        <div role="status" className="notice ok" style={{ marginBottom: 16 }}>
          <b>{sp.file}</b>: {sp.inserted} new, {sp.duplicates} already imported, {sp.skipped} skipped (pending or blank),{" "}
          {sp.review} to review, {sp.matched} invoice payment{sp.matched === "1" ? "" : "s"} matched.{" "}
          {Number(sp.review) > 0 && <Link href="/transactions?review=1">Review them</Link>}
        </div>
      )}

      <form id="upload-statement" action={uploadCsv} className="panel form-stack" style={{ maxWidth: 600 }}>
        <label>
          Account<br />
          <select name="account" required defaultValue="">
            <option value="" disabled>Choose the account this statement is from</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        <label>
          CSV file<br />
          <input type="file" name="file" accept=".csv,text/csv" required />
        </label>
        <div><SubmitButton className="primary" pendingLabel="Importing statement…" disabled={accounts.length === 0}>Import statement</SubmitButton></div>
        {accounts.length === 0 && <p className="tiny muted">No ledger accounts are configured. Add them in config/accounts.json and run the database setup first.</p>}
      </form>

      <h2 id="statement-help">Find your bank’s CSV export</h2>
      <ul>
        <li><b>Revolut (personal):</b> app → account → ⋯ → Statement → Excel/CSV, pick the period.</li>
        <li><b>Revolut Business:</b> web → Transactions → Export → CSV. (A direct API sync replaces this in phase 3.)</li>
        <li><b>Eurobank:</b> e-Banking → account → Κινήσεις → export. If it only offers Excel, open it and “Save as CSV”.</li>
      </ul>
      <p className="muted">Or drop files into <code>data/imports/&lt;account-id&gt;/</code> and run <code>pnpm ingest --inbox</code>.</p>
    </>
  );
}
