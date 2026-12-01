/** Offline recovery drill. Always writes a NEW database; never opens your live books. */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { restoreSnapshot, type Snapshot } from "../lib/backup";
const [snapshotFile, outputFile] = process.argv.slice(2);
if (!snapshotFile || !outputFile)
  throw new Error(
    "Usage: pnpm tsx scripts/restore-backup.ts <database.json> <new-recovery.db>",
  );
const snapshot = JSON.parse(fs.readFileSync(snapshotFile, "utf8")) as Snapshot;
fs.mkdirSync(path.dirname(path.resolve(outputFile)), { recursive: true });
const fd = fs.openSync(outputFile, "wx", 0o600);
fs.closeSync(fd);
const db = new Database(outputFile);
try {
  db.pragma("foreign_keys = ON");
  const counts = restoreSnapshot(db, snapshot);
  // Old credentials must not gain access to restored historical financial state.
  db.prepare("UPDATE mobile_devices SET revoked_at=datetime('now')").run();
  db.prepare("DELETE FROM mobile_authorizations").run();
  const check = db.pragma("integrity_check") as { integrity_check: string }[];
  if (check[0]?.integrity_check !== "ok")
    throw new Error("SQLite integrity check failed.");
  console.log(
    JSON.stringify({
      restored: true,
      phoneAccessRevoked: true,
      tables: counts,
    }),
  );
} finally {
  db.close();
}
