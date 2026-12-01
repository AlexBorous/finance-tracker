/** Pull new transactions from every connected bank. Run nightly by launchd (see scripts/install-schedule.sh). */
import { syncAll } from "../lib/banksync";
import { getDb } from "../lib/db";

try { process.loadEnvFile(".env.local"); } catch { /* no .env.local yet */ }

async function main() {

  // --full re-reads the last 90 days (safe: rows already stored are recognised).
  // A date (pnpm sync 2026-01-01) asks the banks for history from that day; some banks only give 90 days.
  const results = await syncAll(undefined, new Date(), { full: process.argv.includes("--full"), from: process.argv.find((a: string) => /^\d{4}-\d{2}-\d{2}$/.test(a)) });
for (const r of results) {
  console.log(`${r.account}: ${r.fetched} fetched, ${r.inserted} new, ${r.matchedCsv} already imported from CSV, ${r.pending} pending skipped`);
}
const conns = getDb().prepare("SELECT bank, psu_type, status, valid_until, last_error FROM bank_connections WHERE status != 'pending'").all() as
  { bank: string; psu_type: string; status: string; valid_until: string | null; last_error: string | null }[];
for (const c of conns) {
  const days = c.valid_until ? Math.floor((Date.parse(c.valid_until) - Date.now()) / 86400_000) : null;
  if (c.status !== "active") console.log(`⚠ ${c.bank} (${c.psu_type}) is ${c.status}${c.last_error ? `: ${c.last_error}` : ""} — reconnect on the Connect page`);
  else if (days !== null && days < 14) console.log(`⚠ ${c.bank} (${c.psu_type}) consent ends in ${days} days — reconnect on the Connect page`);
}
if (!conns.length) console.log("No banks connected yet. Open http://127.0.0.1:3456/connect");
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
