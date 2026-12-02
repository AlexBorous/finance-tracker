import fs from "node:fs";
import path from "node:path";

/** Parse a config file, naming the file when the JSON is broken (a hand-edited typo is the usual cause). */
export function readJsonFile<T>(file: string): T {
  const text = fs.readFileSync(file, "utf8");
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new Error(`${path.relative(process.cwd(), file)} is not valid JSON: ${(error as Error).message}`);
  }
}

export function readConfig<T>(name: string): T {
  const file = path.join(process.cwd(), "config", `${name}.json`);
  const fallback = path.join(process.cwd(), "config", `${name}.example.json`);
  return readJsonFile<T>(fs.existsSync(file) ? file : fallback);
}
export function readLocalRules<T>(): T[] {
  const file = path.join(process.cwd(), "config", "rules.local.json");
  return fs.existsSync(file) ? readJsonFile<T[]>(file) : [];
}
export function writeLocalRules(rules: unknown[]): void {
  fs.writeFileSync(path.join(process.cwd(), "config", "rules.local.json"), JSON.stringify(rules, null, 1) + "\n");
}
