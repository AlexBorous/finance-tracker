/**
 * Import bank CSVs.
 *   pnpm ingest <account-id> <file.csv> [more.csv...]
 *   pnpm ingest --inbox   imports data/imports/<account-id>/*.csv and moves them to data/imports/done/
 */
import fs from "node:fs";
import path from "node:path";
import { importCsv } from "../lib/importer";
import { getDb } from "../lib/db";

function run(accountId: string, file: string) {
  const r = importCsv(fs.readFileSync(file, "utf8"), accountId, path.basename(file));
  console.log(
    `${r.file} → ${accountId}: ${r.inserted} new, ${r.duplicates} already imported, ${r.skipped.length} skipped, ` +
      `${r.needsReview} to review, ${r.invoicesMatched} invoice payments matched`,
  );
  if (r.skipped.length) console.log("  skipped:", r.skipped.slice(0, 5).map((s) => `row ${s.row} (${s.reason})`).join(", "));
}

const args = process.argv.slice(2);
if (args[0] === "--inbox") {
  const inbox = path.join(process.cwd(), "data", "imports");
  const done = path.join(inbox, "done");
  fs.mkdirSync(done, { recursive: true });
  const accounts = (getDb().prepare("SELECT id FROM accounts").all() as { id: string }[]).map((a) => a.id);
  for (const id of accounts) {
    const dir = path.join(inbox, id);
    if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); continue; }
    for (const f of fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".csv"))) {
      const full = path.join(dir, f);
      run(id, full);
      fs.renameSync(full, path.join(done, `${id}__${f}`));
    }
  }
} else if (args.length >= 2) {
  for (const f of args.slice(1)) run(args[0], f);
} else {
  console.error("Usage: pnpm ingest <account-id> <file.csv>  |  pnpm ingest --inbox");
  process.exit(1);
}
