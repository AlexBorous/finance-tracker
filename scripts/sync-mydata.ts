/**
 * Read your myDATA documents from AADE (both directions) into the tracker.
 *   pnpm mydata               → this year so far
 *   pnpm mydata 2026-01-01    → from that date to today
 * Needs MYDATA_USER_ID, MYDATA_SUBSCRIPTION_KEY and MYDATA_ENV=prod in .env.local.
 */
import { getDb } from "../lib/db";
import { myDataConfigured, myDataEnv, syncMyData } from "../lib/mydata";

try { process.loadEnvFile(".env.local"); } catch { /* no .env.local yet */ }

async function main() {
  if (!myDataConfigured()) {
    console.log("myDATA is not connected yet: add MYDATA_USER_ID and MYDATA_SUBSCRIPTION_KEY to .env.local (see the AADE page in the app).");
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const from = process.argv.find((a: string) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? `${today.slice(0, 4)}-01-01`;
  const db = getDb();
  try {
    const r = await syncMyData(from, today);
    db.prepare("INSERT INTO mydata_sync (id, last_at, last_error) VALUES (1, datetime('now'), NULL) ON CONFLICT(id) DO UPDATE SET last_at = excluded.last_at, last_error = NULL").run();
    console.log(`myDATA (${myDataEnv()}) ${from} → ${today}: ${r.received} received, ${r.transmitted} issued by you, ${r.newDocs} new, ${r.marksFilled} MARKs filled, ${r.cancelled} cancelled.`);
  } catch (e) {
    db.prepare("INSERT INTO mydata_sync (id, last_error) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET last_error = excluded.last_error").run((e as Error).message);
    console.error((e as Error).message);
    process.exitCode = 1;
  }
}
main();
