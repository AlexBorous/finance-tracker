import fs from "node:fs";
import path from "node:path";

export function readConfig<T>(name: string): T {
  const file = path.join(process.cwd(), "config", `${name}.json`);
  const fallback = path.join(process.cwd(), "config", `${name}.example.json`);
  return JSON.parse(fs.readFileSync(fs.existsSync(file) ? file : fallback, "utf8")) as T;
}
export function readLocalRules<T>(): T[] {
  const file = path.join(process.cwd(), "config", "rules.local.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) as T[] : [];
}
export function writeLocalRules(rules: unknown[]): void {
  fs.writeFileSync(path.join(process.cwd(), "config", "rules.local.json"), JSON.stringify(rules, null, 1) + "\n");
}
