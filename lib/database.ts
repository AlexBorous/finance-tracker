/** The synchronous SQLite operations used by the finance domain. */
export interface SqlDatabase {
  prepare(sql: string): {
    all(...values: unknown[]): unknown[];
    get(...values: unknown[]): unknown;
    run(...values: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  };
  exec(sql: string): unknown;
  pragma(sql: string): unknown;
  transaction<T>(callback: () => T): () => T;
}
