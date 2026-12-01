import { completeConnection } from "./banksync";

/** Handles ?code=&state=&error= from the bank redirect. Returns where to send the browser next. */
export async function finishCallback(params: URLSearchParams): Promise<string> {
  const error = params.get("error");
  if (error) return "/connect?error=" + encodeURIComponent(`The bank returned: ${params.get("error_description") ?? error}`);
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) return "/connect?error=" + encodeURIComponent("The link is missing code or state.");
  try {
    const r = await completeConnection(code, state);
    return "/connect?ok=" + encodeURIComponent(`Connected: ${r.accounts} account${r.accounts === 1 ? "" : "s"}. Check which ledger account each one feeds, then sync.`);
  } catch (e) {
    return "/connect?error=" + encodeURIComponent((e as Error).message);
  }
}
