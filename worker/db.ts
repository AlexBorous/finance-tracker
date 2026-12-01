import { workspaceDb } from './context';
export const getDb = workspaceDb;
export function isSandboxDb() { return false; }
