import type { SqlDatabase } from "./database";
import { SCHEMA, migrate } from "./db-schema";
import { createHash } from "node:crypto";
type Value = string | number | null;
export interface Snapshot {
  version: 1;
  createdAt: string;
  tables: { name: string; columns: string[]; rows: Value[][] }[];
}
export function databaseSnapshot(db: SqlDatabase): Snapshot {
  const tables = (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__cf_%' ORDER BY name",
      )
      .all() as { name: string }[]
  ).filter((t) => t.name !== "mobile_authorizations");
  return db.transaction(() => ({
    version: 1 as const,
    createdAt: new Date().toISOString(),
    tables: tables.map(({ name }) => {
      if (!/^[a-z_]+$/.test(name)) throw new Error("Unknown backup table.");
      const columns = (
        db.prepare(`PRAGMA table_info("${name}")`).all() as { name: string }[]
      ).map((c) => c.name);
      const rows = db.prepare(`SELECT * FROM "${name}"`).all() as Record<
        string,
        Value
      >[];
      return { name, columns, rows: rows.map((r) => columns.map((c) => r[c])) };
    }),
  }))();
}
export function snapshotHash(snapshot: Snapshot) {
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}
/** Restore into an empty recovery database only. Production replacement is an operator procedure. */
export function restoreSnapshot(db: SqlDatabase, snapshot: Snapshot) {
  if (snapshot.version !== 1 || !Array.isArray(snapshot.tables))
    throw new Error("Unsupported snapshot.");
  db.exec(SCHEMA);
  migrate(db);
  db.exec(
    "CREATE TABLE IF NOT EXISTS workspace_config(name TEXT PRIMARY KEY,value TEXT NOT NULL)",
  );
  const tables = new Set(
    (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__cf_%'",
        )
        .all() as { name: string }[]
    ).map((r) => r.name),
  );
  for (const name of tables) {
    if (!/^[a-z_]+$/.test(name)) throw new Error("Unknown table.");
    if (db.prepare(`SELECT 1 FROM "${name}" LIMIT 1`).get())
      throw new Error("Recovery target must be empty.");
  }
  return db.transaction(() => {
    db.pragma("defer_foreign_keys = ON");
    const counts: Record<string, number> = {};
    const seen = new Set<string>();
    for (const t of snapshot.tables) {
      if (!tables.has(t.name) || seen.has(t.name) || !/^[a-z_]+$/.test(t.name))
        throw new Error("Invalid backup table.");
      seen.add(t.name);
      const columns = new Set(
        (
          db.prepare(`PRAGMA table_info("${t.name}")`).all() as {
            name: string;
          }[]
        ).map((r) => r.name),
      );
      if (
        !t.columns.length ||
        new Set(t.columns).size !== t.columns.length ||
        t.columns.some((c) => !columns.has(c) || !/^[a-z_][a-z0-9_]*$/.test(c))
      )
        throw new Error("Invalid backup columns.");
      const insert = db.prepare(
        `INSERT INTO "${t.name}" (${t.columns.map((c) => `"${c}"`).join(",")}) VALUES (${t.columns.map(() => "?").join(",")})`,
      );
      for (const row of t.rows) {
        if (
          row.length !== t.columns.length ||
          row.some(
            (v) => v !== null && typeof v !== "string" && typeof v !== "number",
          )
        )
          throw new Error("Invalid backup value.");
        insert.run(...row);
      }
      counts[t.name] = (
        db.prepare(`SELECT COUNT(*) AS n FROM "${t.name}"`).get() as {
          n: number;
        }
      ).n;
      if (counts[t.name] !== t.rows.length)
        throw new Error("Restored row count mismatch.");
      const restored = db
        .prepare(
          `SELECT ${t.columns.map((c) => `"${c}"`).join(",")} FROM "${t.name}"`,
        )
        .all() as Record<string, Value>[];
      const canonical = (rows: Value[][]) =>
        JSON.stringify(rows.map((row) => JSON.stringify(row)).sort());
      if (
        canonical(restored.map((row) => t.columns.map((c) => row[c]))) !==
        canonical(t.rows)
      )
        throw new Error("Restored table data mismatch.");
    }
    if ((db.pragma("foreign_key_check") as unknown[]).length)
      throw new Error("Restored foreign keys are invalid.");
    return counts;
  })();
}
