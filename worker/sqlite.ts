import type { SqlDatabase } from '../lib/database';

/** Map the existing finance queries to durable SQLite without network round trips. */
export function createDatabase(storage: DurableObjectStorage): SqlDatabase {
  function bindings(values: unknown[]): (string | number | null | ArrayBuffer)[] {
    const flattened = values.length === 1 && Array.isArray(values[0]) ? values[0] : values;
    return flattened.map(value => {
      if (value === null || typeof value === 'string' || typeof value === 'number' || value instanceof ArrayBuffer) return value;
      throw new TypeError('Unsupported SQLite parameter.');
    });
  }
  return {
    prepare(sql) {
      return {
        all: (...values) => storage.sql.exec(sql, ...bindings(values)).toArray(),
        get: (...values) => storage.sql.exec(sql, ...bindings(values)).toArray()[0],
        run(...values) {
          storage.sql.exec(sql, ...bindings(values)).toArray();
          const row = storage.sql.exec<{changes: number; id: number}>('SELECT changes() AS changes, last_insert_rowid() AS id').one();
          return {changes: row.changes, lastInsertRowid: row.id};
        },
      };
    },
    exec: sql => storage.sql.exec(sql).toArray(),
    pragma: sql => storage.sql.exec(`PRAGMA ${sql}`).toArray(),
    transaction: callback => () => storage.transactionSync(callback),
  };
}
