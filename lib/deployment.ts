/**
 * Where this copy of the app is deployed: Cloudflare account, Worker, bucket and the one owner email.
 * Read from the git-ignored config/deployment.json so each person deploys their own private copy.
 * Node only (deploy config and scripts); the Worker receives these values as bindings.
 */
import fs from "node:fs";
import path from "node:path";

export interface Deployment {
  /** Cloudflare account ID. */
  accountId: string;
  /** Optional `cf` auth profile used by the deploy scripts. */
  profile?: string;
  workerName: string;
  bucketName: string;
  /** Public URL of the Worker, e.g. https://<worker>.<subdomain>.workers.dev */
  origin: string;
  /** https://<team>.cloudflareaccess.com */
  accessIssuer: string;
  /** Application Audience (AUD) tag of the Access application. */
  accessAudience: string;
  /** The only email allowed into this workspace. */
  ownerEmail: string;
}

const FILE = "config/deployment.json";

export function getDeployment(): Deployment {
  const file = path.resolve(FILE);
  if (!fs.existsSync(file)) throw new Error(`${FILE} is missing. Copy config/deployment.example.json and fill it in.`);
  let value: Partial<Deployment>;
  try {
    value = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${FILE} is not valid JSON: ${(error as Error).message}`);
  }
  const checks: [keyof Deployment, RegExp][] = [
    ["accountId", /^[0-9a-f]{32}$/],
    ["workerName", /^[a-z0-9-]{1,63}$/],
    ["bucketName", /^[a-z0-9-]{3,63}$/],
    ["origin", /^https:\/\/[a-z0-9.-]+$/],
    ["accessIssuer", /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/],
    ["accessAudience", /^[0-9a-f]{64}$/],
    // Lowercase only: the email also names the cloud workspace, so "You@" and "you@" would be two different books.
    ["ownerEmail", /^[^@\sA-Z]+@[^@\sA-Z]+\.[^@\sA-Z]+$/],
  ];
  for (const [key, pattern] of checks)
    if (typeof value[key] !== "string" || !pattern.test(value[key]))
      throw new Error(`${FILE}: "${key}" is missing or invalid${key === "ownerEmail" ? " (a lowercase email address)" : ""}.`);
  if (value.profile !== undefined && (typeof value.profile !== "string" || !value.profile))
    throw new Error(`${FILE}: "profile" must be a profile name or left out.`);
  return value as Deployment;
}
