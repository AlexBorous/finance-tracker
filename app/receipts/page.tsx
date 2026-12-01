import Link from "next/link";
import { getDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { receipts } from "@/lib/receipts";
import { PageHeader } from "../ui";
import { ReceiptUpload } from "./upload";
import { attachReceipt } from "./actions";
import { SubmitButton } from "../feedback";
export default async function Receipts({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const all = receipts(),
    q = await searchParams;
  const transactions = getDb()
    .prepare(
      "SELECT id,date,description,amount_cents FROM transactions ORDER BY date DESC,id DESC LIMIT 300",
    )
    .all() as {
    id: number;
    date: string;
    description: string;
    amount_cents: number;
  }[];
  return (
    <>
      <PageHeader
        title="Receipt inbox"
        description="Keep supporting documents with your bank transactions."
      />
      {q.error && <p role="alert">{q.error}</p>}
      {q.saved && <p role="status">Receipt attached.</p>}
      <section className="panel">
        <ReceiptUpload />
        <p className="muted">
          JPEG, PNG or PDF, up to 8 MB each. Original files are private. No
          amounts or tax deductions are inferred from an upload.
        </p>
      </section>
      {!all.length && (
        <p>
          No receipts yet. Upload one here or share a receipt into Finance on
          Android.
        </p>
      )}
      <datalist id="receipt-transactions">
        {transactions.map((t) => (
          <option key={t.id} value={t.id}>
            {t.date} · {t.description} · {formatCents(t.amount_cents)}
          </option>
        ))}
      </datalist>
      {all.map((r) => (
        <section className="planning-record" key={r.id}>
          <b>{r.filename}</b>
          <span>
            {Math.ceil(r.size / 1024)} KB · {r.createdAt} UTC
          </span>
          <a href={"/api/receipts?id=" + r.id}>Download original</a>
          {r.transactionId ? (
            <Link
              href={
                "/transactions?focus=" +
                r.transactionId +
                "#transaction-" +
                r.transactionId
              }
            >
              Linked to transaction #{r.transactionId}
            </Link>
          ) : (
            <p className="muted">Waiting for a transaction</p>
          )}
          <form action={attachReceipt} className="row">
            <input type="hidden" name="id" value={r.id} />
            <label>
              Transaction ID
              <input
                name="transactionId"
                type="number"
                list="receipt-transactions"
                min="1"
                required
                defaultValue={r.transactionId ?? ""}
              />
            </label>
            <SubmitButton pendingLabel="Attaching…">
              Attach to transaction
            </SubmitButton>
          </form>
        </section>
      ))}
    </>
  );
}
