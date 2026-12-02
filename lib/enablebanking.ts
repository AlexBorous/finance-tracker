/**
 * Minimal Enable Banking client (open banking / PSD2 account information).
 * Docs: https://enablebanking.com/docs/api/reference/
 *
 * You register your own application at https://enablebanking.com (Control Panel), download the
 * private key (<app-id>.pem) into config/, and set ENABLEBANKING_APP_ID in .env.local.
 * Linking your own accounts puts the app in "restricted" mode: it can only read those accounts.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const API = "https://api.enablebanking.com";

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function getAppConfig() {
  const appId = process.env.ENABLEBANKING_APP_ID;
  const keyPath = process.env.ENABLEBANKING_KEY_PATH ?? (appId ? path.join(process.cwd(), "config", `${appId}.pem`) : "");
  // Optional override. Normally the first redirect URL registered on your Enable Banking app is used.
  const redirectUrl = process.env.ENABLEBANKING_REDIRECT_URL || null;
  return { appId, keyPath, redirectUrl, configured: Boolean(appId && (process.env.ENABLEBANKING_PRIVATE_KEY || (keyPath && fs.existsSync(keyPath)))) };
}

/** RS256 JWT, kid = application id, max TTL 24h (we use 1h). */
export function makeJwt(appId: string, privateKeyPem: string, now = Math.floor(Date.now() / 1000)): string {
  const header = base64url(JSON.stringify({ typ: "JWT", alg: "RS256", kid: appId }));
  const body = base64url(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 }));
  const signature = crypto.sign("RSA-SHA256", Buffer.from(`${header}.${body}`), privateKeyPem);
  return `${header}.${body}.${base64url(signature)}`;
}

export class EnableBankingError extends Error {
  constructor(public status: number, public body: unknown) {
    super(`Enable Banking ${status}: ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
}

type Fetch = typeof fetch;

export class EnableBanking {
  // Keep native fetch on the global receiver; a client-method receiver throws in Workers.
  constructor(private appId: string, private privateKey: string, private fetchImpl: Fetch = (input, init) => fetch(input, init)) {}

  static fromEnv(fetchImpl?: Fetch): EnableBanking {
    const c = getAppConfig();
    if (!c.configured) {
      throw new Error("Enable Banking is not set up: set ENABLEBANKING_APP_ID in .env.local and put the key at config/<app-id>.pem");
    }
    return new EnableBanking(c.appId!, process.env.ENABLEBANKING_PRIVATE_KEY || fs.readFileSync(c.keyPath, "utf8"), fetchImpl);
  }

  private async call<T>(method: string, pathname: string, body?: unknown): Promise<T> {
    const res = await this.fetchImpl(API + pathname, {
      method,
      headers: {
        Authorization: `Bearer ${makeJwt(this.appId, this.privateKey)}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A stalled bank API must fail the sync, not hang it.
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    const json = text ? safeJson(text) : null;
    if (!res.ok) throw new EnableBankingError(res.status, json ?? text);
    return json as T;
  }

  /** country omitted = every bank the app can see (useful in sandbox, where the Mock ASPSP lives). */
  listBanks(country?: string) {
    const q = new URLSearchParams({ service: "AIS" });
    if (country) q.set("country", country);
    return this.call<{ aspsps: Aspsp[] }>("GET", `/aspsps?${q}`);
  }

  /** Your application's settings: environment (SANDBOX | PRODUCTION) and whitelisted redirect URLs. */
  application() {
    return this.call<{ name?: string; environment: "SANDBOX" | "PRODUCTION" | string; redirect_urls: string[]; active?: boolean }>("GET", "/application");
  }

  startAuth(p: { bank: string; country: string; psuType: "personal" | "business"; validUntil: string; state: string; redirectUrl: string }) {
    return this.call<{ url: string; authorization_id: string }>("POST", "/auth", {
      access: { valid_until: p.validUntil },
      aspsp: { name: p.bank, country: p.country },
      state: p.state,
      redirect_url: p.redirectUrl,
      psu_type: p.psuType,
    });
  }

  createSession(code: string) {
    return this.call<SessionResponse>("POST", "/sessions", { code });
  }

  getSession(sessionId: string) {
    return this.call<{ status: string; access: { valid_until: string } }>("GET", `/sessions/${sessionId}`);
  }

  async *transactions(accountUid: string, dateFrom: string): AsyncGenerator<EbTransaction[]> {
    let continuation: string | null = null;
    do {
      const q = new URLSearchParams({ date_from: dateFrom });
      if (continuation) q.set("continuation_key", continuation);
      const page: { transactions: EbTransaction[]; continuation_key: string | null } = await this.call(
        "GET",
        `/accounts/${accountUid}/transactions?${q}`,
      );
      yield page.transactions ?? [];
      continuation = page.continuation_key ?? null;
    } while (continuation);
  }

  balances(accountUid: string) {
    return this.call<{ balances: { name: string; balance_amount: { amount: string; currency: string }; balance_type: string; reference_date?: string }[] }>(
      "GET",
      `/accounts/${accountUid}/balances`,
    );
  }
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return null; }
}

export interface Aspsp { name: string; country: string; psu_types: string[]; maximum_consent_validity?: number; beta?: boolean }

export interface SessionResponse {
  session_id: string;
  accounts: { uid: string; account_id?: { iban?: string }; name?: string; currency?: string; product?: string }[];
  aspsp: { name: string; country: string };
  psu_type: string;
  access: { valid_until: string };
}

export interface EbTransaction {
  entry_reference?: string | null;
  transaction_id?: string | null;
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator: "CRDT" | "DBIT";
  status?: "BOOK" | "PDNG" | string;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  remittance_information?: string[] | null;
  creditor?: { name?: string } | null;
  debtor?: { name?: string } | null;
  bank_transaction_code?: { description?: string } | null;
  note?: string | null;
}
