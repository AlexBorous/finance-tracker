/**
 * Re-apply the rules to existing transactions after you change them.
 *   pnpm reclassify            → preview: counts what would change, writes nothing
 *   pnpm reclassify --apply    → write the changes
 * Never touches rows you categorised by hand, nor payments matched to an invoice.
 */
import { getDb } from "../lib/db";
import { classify, getRules } from "../lib/rules";

const apply = process.argv.includes("--apply");
const db = getDb();
const rules = getRules();
// Manual decisions: rule_id NULL and already reviewed.
const rows = db.prepare(`
  SELECT t.id, t.description, t.amount_cents, t.account_id, t.category, t.scope, t.needs_review, a.scope account_scope
  FROM transactions t JOIN accounts a ON a.id = t.account_id
  WHERE COALESCE(t.rule_id, '') != 'invoice-match' AND NOT (t.rule_id IS NULL AND t.needs_review = 0)
`).all() as { id: number; description: string; amount_cents: number; account_id: string; category: string | null; scope: string; needs_review: number; account_scope: "personal" | "business" }[];

const update = db.prepare("UPDATE transactions SET revision=revision+1, scope = ?, category = ?, rule_id = ?, needs_review = ? WHERE id = ?");
const byRule = new Map<string, number>();
let changed = 0;
db.transaction(() => {
  for (const r of rows) {
    const c = classify({ description: r.description, amountCents: r.amount_cents, accountId: r.account_id }, r.account_scope, rules);
    const review = c.needsReview ? 1 : 0;
    if (c.category === r.category && c.scope === r.scope && review === r.needs_review) continue;
    changed++;
    byRule.set(c.ruleId ?? "(no rule)", (byRule.get(c.ruleId ?? "(no rule)") ?? 0) + 1);
    if (apply) update.run(c.scope, c.category, c.ruleId, review, r.id);
  }
})();

console.log(`${apply ? "Updated" : "Would update"} ${changed} of ${rows.length} rule-managed transactions.`);
for (const [rule, n] of [...byRule].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${rule}`);
const left = (db.prepare("SELECT COUNT(*) n FROM transactions WHERE needs_review = 1").get() as { n: number }).n;
if (apply) console.log(`Review queue now: ${left}`);
else console.log("Run with --apply to write these changes.");
