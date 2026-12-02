/**
 * Runs every test in scripts/tests, each in its own process. Tests that touch SQLite create
 * their own temporary database, so this never reads or changes data/finance.db.
 * The smoke tests start a built app, so they run separately: pnpm test:smoke
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const DIR = "scripts/tests";
const SMOKE = new Set(["ux-routes.test.ts", "cloud-runtime.test.ts"]);
const files = fs.readdirSync(DIR).filter((file) => file.endsWith(".test.ts") && !SMOKE.has(file)).sort();

const failed = files.filter((file) => {
  console.log(`\n▶ ${file}`);
  return spawnSync(process.execPath, ["--import", "tsx", path.join(DIR, file)], { stdio: "inherit" }).status !== 0;
});

console.log(`\n${files.length - failed.length}/${files.length} test files passed.`);
if (failed.length) {
  console.error(`Failed: ${failed.join(", ")}`);
  process.exit(1);
}
