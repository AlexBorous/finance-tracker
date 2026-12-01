import { getDb } from "./db";
import { DESTINATIONS } from "./navigation";

const normalise = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("el-GR");

export function searchFinance(raw: string) {
  const query = raw.trim().slice(0, 160);
  const terms = normalise(query).split(/\s+/).filter(Boolean);
  const pages = query ? DESTINATIONS.filter((d) => terms.every((term) => normalise(`${d.label} ${d.description} ${d.keywords}`).includes(term))) : [...DESTINATIONS];
  if (!query) return { query, pages, transactions: [], invoices: [], documents: [], questions: [] };
  const db = getDb();
  db.function("finance_search", { deterministic: true }, (value: unknown) => normalise(String(value ?? "")));
  // Literal substring search: '%' and '_' supplied by a user are not wildcards.
  const match = `%${normalise(query).replace(/[\\%_]/g, "\\$&")}%`;
  const amount = /^-?\d+([.,]\d{1,2})?$/.test(query) ? Math.round(Math.abs(Number(query.replace(",", "."))) * 100) : null;
  const transactions = db.prepare(`SELECT t.id, t.date, t.description, t.amount_cents, t.currency, a.name account
    FROM transactions t JOIN accounts a ON a.id=t.account_id
    WHERE finance_search(t.description) LIKE ? ESCAPE '\\' OR finance_search(t.note) LIKE ? ESCAPE '\\'
      OR ABS(t.amount_cents) = ?
    ORDER BY t.date DESC, t.id DESC LIMIT 20`).all(match, match, amount) as { id: number; date: string; description: string; amount_cents: number; currency: string; account: string }[];
  const invoices = db.prepare(`SELECT i.id, c.name, i.number, i.mark, i.issue_date, i.payable_cents, i.status
    FROM invoices i JOIN clients c ON c.id=i.client_id
    WHERE finance_search(c.name) LIKE ? ESCAPE '\\' OR c.afm LIKE ? ESCAPE '\\' OR i.number LIKE ? ESCAPE '\\' OR i.mark LIKE ? ESCAPE '\\'
    ORDER BY i.issue_date DESC LIMIT 20`).all(match, match, match, match) as { id: number; name: string; number: string | null; mark: string | null; issue_date: string; payable_cents: number; status: string }[];
  const documents = db.prepare(`SELECT d.mark, d.issue_date, d.issuer_afm, d.counterpart_afm, d.direction, v.name vendor_name, d.net_cents
    FROM mydata_docs d LEFT JOIN mydata_vendors v ON v.afm=d.issuer_afm
    WHERE d.cancelled=0 AND (d.mark LIKE ? ESCAPE '\\' OR d.issuer_afm LIKE ? ESCAPE '\\' OR d.counterpart_afm LIKE ? ESCAPE '\\'
      OR finance_search(v.name) LIKE ? ESCAPE '\\' OR finance_search(d.issuer_name) LIKE ? ESCAPE '\\' OR finance_search(d.counterpart_name) LIKE ? ESCAPE '\\')
    ORDER BY d.issue_date DESC LIMIT 20`).all(match, match, match, match, match, match) as { mark: string; issue_date: string; issuer_afm: string; counterpart_afm: string | null; direction: string; vendor_name: string | null; net_cents: number }[];
  const questions = db.prepare(`SELECT id, question, answer, status FROM audit_items
    WHERE finance_search(question) LIKE ? ESCAPE '\\' OR finance_search(answer) LIKE ? ESCAPE '\\' OR finance_search(context) LIKE ? ESCAPE '\\'
    ORDER BY id DESC LIMIT 20`).all(match, match, match) as { id: number; question: string; answer: string | null; status: string }[];
  return { query, pages, transactions, invoices, documents, questions };
}
