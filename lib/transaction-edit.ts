import { getDb } from "./db";
import { CATEGORY_BY_ID } from "./categories";
import { RequestError } from "./request-body";
import { readLocalRules, writeLocalRules } from "./config-store";
import { escapeRegex, merchantKey } from "./merchant";
export function editTransaction(input: Record<string, unknown>) {
  const { id, revision, category, note, askAccountant } = input;
  if (
    !Number.isSafeInteger(id) ||
    Number(id) < 1 ||
    !Number.isSafeInteger(revision) ||
    Number(revision) < 0
  )
    throw new RequestError("Invalid transaction.");
  if (
    category !== undefined &&
    (typeof category !== "string" || !CATEGORY_BY_ID.has(category))
  )
    throw new RequestError("Unknown category.");
  if (note !== undefined && (typeof note !== "string" || note.length > 2000))
    throw new RequestError("Notes can have up to 2000 characters.");
  if (askAccountant !== undefined && typeof askAccountant !== "boolean")
    throw new RequestError("Invalid accountant flag.");
  const db = getDb();
  return db.transaction(() => {
    const tx = db
      .prepare(
        "SELECT t.*,a.name AS account FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.id=?",
      )
      .get(id) as
      | {
          date: string;
          description: string;
          amount_cents: number;
          account: string;
          revision: number;
        }
      | undefined;
    if (!tx) throw new RequestError("Transaction not found.", 404);
    if (tx.revision !== revision)
      throw new RequestError(
        "This transaction changed elsewhere. Refresh before saving.",
        409,
      );
    if (category !== undefined) {
      const cat = CATEGORY_BY_ID.get(category as string)!;
      db.prepare(
        "UPDATE transactions SET category=?,scope=?,needs_review=0,rule_id=NULL WHERE id=?",
      ).run(cat.id, cat.scope, id);
    }
    if (note !== undefined)
      db.prepare("UPDATE transactions SET note=? WHERE id=?").run(
        note || null,
        id,
      );
    if (
      askAccountant &&
      !db
        .prepare(
          "SELECT 1 FROM audit_items WHERE transaction_id=? AND status!='answered' AND discarded_at IS NULL",
        )
        .get(id)
    )
      db.prepare(
        "INSERT INTO audit_items(topic,question,context,transaction_id) VALUES ('categorisation',?,?,?)",
      ).run(
        "Πώς πρέπει να καταχωριστεί αυτή η συναλλαγή; Χρειάζεται κάποιο επιπλέον δικαιολογητικό;",
        `${tx.date} · ${tx.account} · ${tx.description} · ${(tx.amount_cents / 100).toFixed(2)} EUR`,
        id,
      );
    db.prepare("UPDATE transactions SET revision=revision+1 WHERE id=?").run(
      id,
    );
    return { version: 1, revision: Number(revision) + 1 };
  })();
}

export const SORTED_BY_CLAUDE_NOTE = "Sorted by Claude (best guess, change it if wrong)";

/**
 * Applies a sorting file ([{id, category, review?}]) to transactions that have no category yet.
 * Rows you already categorised are never touched. `review: true` keeps a row in the review queue.
 * Checks the whole file before writing anything.
 */
export function applySortedCategories(value: unknown): { applied: number; skipped: number } {
  if (!Array.isArray(value) || value.length === 0) throw new Error("The file must be a non-empty list of transactions.");
  const items = value.map((item, i) => {
    const { id, category, review } = (item ?? {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(id) || Number(id) < 1) throw new Error(`Entry ${i + 1} has no valid "id".`);
    const cat = typeof category === "string" ? CATEGORY_BY_ID.get(category) : undefined;
    if (!cat) throw new Error(`Entry ${i + 1} has an unknown category "${String(category)}".`);
    if (review !== undefined && typeof review !== "boolean") throw new Error(`Entry ${i + 1} has an invalid "review".`);
    return { id: Number(id), cat, review: review === true };
  });
  const db = getDb();
  const update = db.prepare(`
    UPDATE transactions SET revision=revision+1, category=?, scope=?, rule_id=NULL, needs_review=?,
      note=COALESCE(NULLIF(note,'') || char(10),'') || ?
    WHERE id=? AND category IS NULL
  `);
  let applied = 0;
  db.transaction(() => {
    for (const { id, cat, review } of items)
      applied += update.run(cat.id, cat.scope, review ? 1 : 0, SORTED_BY_CLAUDE_NOTE, id).changes;
  })();
  return { applied, skipped: items.length - applied };
}

export interface MerchantRule { id: string; match: string; category: string; direction: "in" | "out" }

/** The rule "this shop is always <category>" for a transaction, or null when the description has no usable shop name. */
export function merchantRuleFor(description: string, amountCents: number, category: string): MerchantRule | null {
  const key = merchantKey(description);
  if (!key || !CATEGORY_BY_ID.has(category)) return null;
  const direction = amountCents < 0 ? "out" : "in";
  // \b only understands Latin letters, so Greek merchant names match without word boundaries.
  const match = /^[\x00-\x7F]+$/.test(key) ? `\\b${escapeRegex(key)}\\b` : escapeRegex(key);
  return { id: `you-${key.toLowerCase().replace(/[^\p{L}\d]+/gu, "-")}-${direction}`, match, category, direction };
}

/** Transactions a merchant rule would set: same direction, not matched to an invoice, not set by you (Claude's guesses count as not set). */
export function rowsForMerchantRule(rule: MerchantRule): { id: number; category: string | null; needs_review: number }[] {
  const re = new RegExp(rule.match, "i");
  const rows = getDb().prepare(`
    SELECT id, description, category, needs_review FROM transactions
    WHERE ${rule.direction === "out" ? "amount_cents < 0" : "amount_cents > 0"}
      AND COALESCE(rule_id,'') != 'invoice-match' AND NOT (rule_id IS NULL AND needs_review = 0 AND COALESCE(note,'') NOT LIKE '%Sorted by Claude%')
  `).all() as { id: number; description: string; category: string | null; needs_review: number }[];
  return rows.filter((r) => re.test(r.description));
}

/**
 * Remembers "this shop is always <category>": saves the rule first in your rules, so new transactions follow it
 * without review, and sets every transaction it covers (see rowsForMerchantRule). Returns how many changed.
 */
export function rememberForMerchant(rule: MerchantRule): number {
  const cat = CATEGORY_BY_ID.get(rule.category)!;
  writeLocalRules([rule, ...readLocalRules<{ id: string }>().filter((r) => r.id !== rule.id)]);
  const db = getDb();
  const update = db.prepare("UPDATE transactions SET revision=revision+1, category = ?, scope = ?, needs_review = 0, rule_id = ? WHERE id = ?");
  const rows = rowsForMerchantRule(rule);
  db.transaction(() => { for (const r of rows) update.run(cat.id, cat.scope, rule.id, r.id); })();
  return rows.length;
}
