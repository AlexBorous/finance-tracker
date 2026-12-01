import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = process.env.FINANCE_DB ?? path.join(DATA_DIR, "finance.db");

/** True when running against a test/sandbox database rather than your real books. */
export function isSandboxDb(): boolean {
  return /sandbox|test/i.test(path.basename(DB_PATH));
}

import { SCHEMA, migrate } from "./db-schema";

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  try {
    db = new Database(DB_PATH);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ERR_DLOPEN_FAILED") {
      throw new Error(
        `The SQLite module was built for a different Node.js version than the one running now (${process.version}). ` +
          "This project uses Node 24. Fix: run `pnpm rebuild better-sqlite3` with Node 24 (`node -v` should print v24.x).",
      );
    }
    throw e;
  }
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}
