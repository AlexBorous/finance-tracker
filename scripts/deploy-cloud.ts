/**
 * One command to ship the cloud app: pnpm deploy:cloud
 * Checks config/clients.json, builds, deploys, then sends the clients list as the CLIENTS_CONFIG
 * secret. The workspace applies it on restart when it changed, so nothing needs uploading by hand.
 */
import { spawnSync } from "node:child_process";
import { getClientsConfig } from "../lib/config";
import { parseClientsConfig } from "../lib/clients";
import { getDeployment } from "../lib/deployment";

const { accountId, profile, workerName } = getDeployment();
const profileArgs = profile ? ["--profile", profile] : [];
const SECRET_LIMIT_BYTES = 5 * 1024;

function run(command: string, args: string[], quiet = false) {
  const result = spawnSync(command, args, {
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
  });
  if (result.status !== 0) {
    if (quiet) process.stderr.write(result.stderr);
    throw new Error(`${command} ${args[0]} ${args[1] ?? ""} failed.`);
  }
}

const clients = JSON.stringify(parseClientsConfig(getClientsConfig()));
if (Buffer.byteLength(clients) > SECRET_LIMIT_BYTES) throw new Error(`clients.json is over ${SECRET_LIMIT_BYTES} bytes, too big for a Worker secret.`);

run("pnpm", ["build:cloud"]);
run("pnpm", ["exec", "cf", "deploy", "--prebuilt", ...profileArgs]);
// Quiet so the value never reaches the terminal.
run("pnpm", ["exec", "cf", "workers", "secrets", "update", "CLIENTS_CONFIG", "--worker", workerName, "--type", "secret_text", "--text", clients, ...profileArgs, "-q"], true);
console.log(`Deployed. Clients list sent (${clients.length} bytes); the workspace applies it on its next request or hourly run.`);
