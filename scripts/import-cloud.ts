/**
 * First load of a new cloud workspace: pnpm import:cloud
 * Run once, after `pnpm db:init` and the first `pnpm deploy:cloud`, and before Cloudflare Access is turned on.
 * Packs the local books and config, sends the integration secrets plus a one-time import token,
 * imports, then deletes the token and the local files holding secrets.
 * The workspace refuses a second import, so this never overwrites existing books.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { getDeployment } from "../lib/deployment";

const { accountId, profile, workerName, origin } = getDeployment();
const profileArgs = profile ? ["--profile", profile] : [];
const PAYLOAD = "data/cloud-migration/payload.json";
const SECRETS = "data/cloud-migration/secrets.json";

function run(args: string[], quiet = false) {
  const result = spawnSync("pnpm", args, {
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
  });
  if (result.status !== 0) {
    // Quiet calls carry secret values in their arguments, so only the tool's own error is shown.
    if (quiet) process.stderr.write(result.stderr);
    throw new Error(`pnpm ${args.slice(0, 4).join(" ")} failed.`);
  }
}

async function postImport(token: string, body: string) {
  // A new secret takes a few seconds to reach the Worker; until then the route answers 404.
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${origin}/__migration`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body,
      redirect: "manual",
    });
    if (response.ok) return response.json();
    if (response.status >= 300 && response.status < 400)
      throw new Error("Cloudflare Access is blocking the import. Run this before turning Access on.");
    if (response.status !== 404 || attempt === 6)
      throw new Error(`Import failed with HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

run(["exec", "tsx", "scripts/prepare-cloud-migration.ts"]);
try {
  const secrets = JSON.parse(fs.readFileSync(SECRETS, "utf8")) as Record<string, string>;
  for (const [name, value] of Object.entries(secrets))
    run(["exec", "cf", "workers", "secrets", "update", name, "--worker", workerName, "--type", "secret_text", "--text", value, ...profileArgs, "-q"], true);
  console.log(`Sent ${Object.keys(secrets).length} secrets: ${Object.keys(secrets).join(", ")}.`);
  const result = await postImport(secrets.MIGRATION_TOKEN, fs.readFileSync(PAYLOAD, "utf8"));
  console.log("Imported:", JSON.stringify(result));
} finally {
  // Local copies of the secrets go first, whatever happened above.
  fs.rmSync(SECRETS, { force: true });
  fs.rmSync(PAYLOAD, { force: true });
  // The token only exists for this import. Removing it switches /__migration off again.
  // A failure here is reported without hiding the error that ended the import.
  try {
    run(["exec", "cf", "workers", "secrets", "delete", "MIGRATION_TOKEN", "--worker", workerName, "-f", ...profileArgs], true);
  } catch {
    console.error(`Could not remove MIGRATION_TOKEN. Remove it with: pnpm exec cf workers secrets delete MIGRATION_TOKEN --worker ${workerName}`);
  }
}
