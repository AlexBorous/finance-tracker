import { workspaceDb } from './context';

export function readConfig<T>(name: string): T {
  const row = workspaceDb().prepare('SELECT value FROM workspace_config WHERE name = ?').get(name) as {value: string} | undefined;
  if (!row) throw new Error('Workspace configuration has not been imported.');
  return JSON.parse(row.value) as T;
}
export function readLocalRules<T>(): T[] {
  const row = workspaceDb().prepare("SELECT value FROM workspace_config WHERE name = 'rules.local'").get() as {value: string} | undefined;
  return row ? JSON.parse(row.value) as T[] : [];
}
export function writeLocalRules(rules: unknown[]): void {
  workspaceDb().prepare("INSERT INTO workspace_config(name,value) VALUES ('rules.local',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(JSON.stringify(rules));
}
