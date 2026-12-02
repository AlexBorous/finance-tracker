import { getDb } from "./db";
import { DESTINATIONS } from "./navigation";
import { foldText, matchesText, placeholders } from "./search-text";

const LIMIT = 20;

/** Pick the first `LIMIT` rows that match. Rows must already be in display order. */
const firstMatches = <T>(rows: T[], matches: (row: T) => boolean) => {
  const found: T[] = [];
  for (const row of rows) if (matches(row) && found.push(row) === LIMIT) break;
  return found;
};

export function searchFinance(raw: string) {
  const query = raw.trim().slice(0, 160);
  const q = foldText(query);
  const terms = q.split(/\s+/).filter(Boolean);
  const pages = query ? DESTINATIONS.filter((d) => terms.every((term) => matchesText(term, `${d.label} ${d.description} ${d.keywords}`))) : [...DESTINATIONS];
  if (!query) return { query, pages, transactions: [], invoices: [], documents: [], questions: [] };
  const db = getDb();
  const amount = /^-?\d+([.,]\d{1,2})?$/.test(query) ? Math.round(Math.abs(Number(query.replace(",", "."))) * 100) : null;

  // Scan only the searchable columns, newest first (idx_tx_date), then load the matching rows.
  const candidates = db.prepare("SELECT id, description, note, amount_cents FROM transactions ORDER BY date DESC, id DESC").all() as
    { id: number; description: string; note: string | null; amount_cents: number }[];
  const ids = firstMatches(candidates, (t) => Math.abs(t.amount_cents) === amount || matchesText(q, t.description, t.note)).map((t) => t.id);
  const transactions = db.prepare(`SELECT t.id, t.date, t.description, t.amount_cents, t.currency, a.name account
    FROM transactions t JOIN accounts a ON a.id=t.account_id
    WHERE t.id IN (${placeholders(ids.length)}) ORDER BY t.date DESC, t.id DESC`).all(...ids) as
    { id: number; date: string; description: string; amount_cents: number; currency: string; account: string }[];

  const invoices = firstMatches(db.prepare(`SELECT i.id, c.name, c.afm, i.number, i.mark, i.issue_date, i.payable_cents, i.status
    FROM invoices i JOIN clients c ON c.id=i.client_id ORDER BY i.issue_date DESC`).all() as
    { id: number; name: string; afm: string; number: string | null; mark: string | null; issue_date: string; payable_cents: number; status: string }[],
  (i) => matchesText(q, i.name, i.afm, i.number, i.mark));

  const documents = firstMatches(db.prepare(`SELECT d.mark, d.issue_date, d.issuer_afm, d.issuer_name, d.counterpart_afm, d.counterpart_name, d.direction, v.name vendor_name, d.net_cents
    FROM mydata_docs d LEFT JOIN mydata_vendors v ON v.afm=d.issuer_afm
    WHERE d.cancelled=0 ORDER BY d.issue_date DESC`).all() as
    { mark: string; issue_date: string; issuer_afm: string; issuer_name: string | null; counterpart_afm: string | null; counterpart_name: string | null; direction: string; vendor_name: string | null; net_cents: number }[],
  (d) => matchesText(q, d.mark, d.issuer_afm, d.counterpart_afm, d.vendor_name, d.issuer_name, d.counterpart_name));

  const questions = firstMatches(db.prepare(`SELECT id, question, answer, context, status FROM audit_items
    WHERE discarded_at IS NULL ORDER BY id DESC`).all() as
    { id: number; question: string; answer: string | null; context: string | null; status: string }[],
  (i) => matchesText(q, i.question, i.answer, i.context));

  return { query, pages, transactions, invoices, documents, questions };
}
