import { AsyncLocalStorage } from 'node:async_hooks';
import type { SqlDatabase } from '../lib/database';

export const workspaceContext = new AsyncLocalStorage<{ db: SqlDatabase; files?: R2Bucket }>();
export function workspaceDb(): SqlDatabase {
  const context = workspaceContext.getStore();
  if (!context) throw new Error('Finance database accessed outside its workspace.');
  return context.db;
}
