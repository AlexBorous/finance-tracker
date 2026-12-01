import { getDb, isSandboxDb } from "@/lib/db";
import { formatCents } from "@/lib/money";
import { EnableBanking, getAppConfig, type Aspsp } from "@/lib/enablebanking";
import { mapBankAccount, pasteBankCallback, startBankConnection, syncBanksNow } from "../actions";
import Link from "next/link";
import { PageHeader, SectionLinks } from "../ui";
import { SubmitButton } from "../feedback";

interface ConnRow { id: number; bank: string; psu_type: string; status: string; valid_until: string | null; last_sync_at: string | null; last_error: string | null }
interface BankAcc { uid: string; connection_id: number; account_id: string | null; iban: string | null; name: string | null; balance_cents: number | null; balance_date: string | null }

// Revolut is licensed in Lithuania, so it may be listed under LT rather than GR.
const COUNTRIES = ["GR", "LT"];

async function loadBanks(): Promise<{ banks: Aspsp[]; env?: string; redirect?: string; error?: string }> {
  try {
    const eb = EnableBanking.fromEnv();
    const app = await eb.application();
    const redirect = getAppConfig().redirectUrl ?? app.redirect_urls?.[0];
    // Sandbox: show everything (the Mock ASPSP isn't Greek). Production: your countries.
    const lists = app.environment === "SANDBOX"
      ? [(await eb.listBanks()).aspsps]
      : await Promise.all(COUNTRIES.map((c) => eb.listBanks(c).then((r) => r.aspsps)));
    const all = lists.flat();
    // Your banks first, then everything else.
    const first = /eurobank|revolut|mock/i;
    return {
      banks: [...all.filter((b) => first.test(b.name)), ...all.filter((b) => !first.test(b.name))],
      env: app.environment,
      redirect,
    };
  } catch (e) {
    return { banks: [], error: (e as Error).message };
  }
}

export default async function Connect({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const cfg = getAppConfig();
  const db = getDb();
  const conns = db.prepare("SELECT * FROM bank_connections WHERE status != 'pending' ORDER BY id").all() as ConnRow[];
  const bankAccounts = db.prepare("SELECT * FROM bank_accounts").all() as BankAcc[];
  const ledger = db.prepare("SELECT id, name FROM accounts ORDER BY name").all() as { id: string; name: string }[];
  const { banks, env, redirect, error: bankError } = cfg.configured ? await loadBanks() : { banks: [] as Aspsp[], env: undefined, redirect: undefined, error: undefined };
  const sandboxDb = isSandboxDb();
  const now = Date.now();

  return (
    <>
      <PageHeader title="Bank connections" description="Check sync status, renew access and choose where each account’s transactions go. Connections are read-only." actions={conns.length > 0 ? <form action={syncBanksNow}><SubmitButton className="primary" pendingLabel="Syncing banks…">Sync bank transactions</SubmitButton></form> : <Link href="/import">Import a CSV instead</Link>} />
      <SectionLinks links={[...(conns.length ? [{ href: "#connected-banks", label: "Connected accounts" }] : []), { href: "#connect-bank", label: cfg.configured ? "Connect / renew access" : "Connection setup" }, ...(cfg.configured ? [{ href: "#finish-connection", label: "Finish bank approval" }] : [])]} />
      {(sandboxDb || env === "SANDBOX") && (
        <div className="notice">
          <b>Sandbox mode.</b> {sandboxDb ? "This is the test database (data/sandbox.db); nothing here touches your real books." : "Your Enable Banking app is a sandbox app. Stop this server and run pnpm dev:sandbox to test it on a separate database."}
        </div>
      )}
      {sp.error && <div role="alert" className="notice bad">{sp.error}</div>}
      {sp.ok && <div role="status" className="notice ok" style={{ marginBottom: 16 }}>{sp.ok}</div>}

      {conns.length > 0 && (
        <>
          <div id="connected-banks" className="row" style={{ marginTop: 28 }}>
            <h2 style={{ margin: 0 }}>Connected</h2>
            <span className="spacer" />
          </div>
          {conns.map((c) => {
            const days = c.valid_until ? Math.floor((Date.parse(c.valid_until) - now) / 86400_000) : null;
            return (
              <div className="card" key={c.id} style={{ marginTop: 10 }}>
                <div className="row">
                  <b>{c.bank}</b><span className="pill">{c.psu_type}</span>
                  {c.status === "active" && days !== null && days < 14 && <span className="pill warn">consent ends in {days} days, reconnect</span>}
                  {c.status !== "active" && <span className="pill bad">{c.status}, reconnect</span>}
                  <span className="spacer" />
                  <span className="muted">{c.last_sync_at ? `last sync ${c.last_sync_at} UTC` : "not synced yet"}{days !== null && c.status === "active" ? ` · access until ${c.valid_until?.slice(0, 10)}` : ""}</span>
                </div>
                {c.last_error && <p className="muted">Last error: {c.last_error}</p>}
                <div className="table-wrap" style={{ marginTop: 10 }}>
                  <table>
                    <thead><tr><th>Bank account</th><th className="num">Balance</th><th>Feeds ledger account</th></tr></thead>
                    <tbody>
                      {bankAccounts.filter((a) => a.connection_id === c.id).map((a) => (
                        <tr key={a.uid}>
                          <td>{a.name ?? "Account"}<div className="muted" style={{ fontSize: 12.5 }}>{a.iban ?? a.uid}</div></td>
                          <td className="num">{a.balance_cents !== null ? formatCents(a.balance_cents) : "—"}</td>
                          <td>
                            <form action={mapBankAccount} className="inline">
                              <input type="hidden" name="uid" value={a.uid} />
                              <select name="account_id" defaultValue={a.account_id ?? ""} aria-label="Ledger account">
                                <option value="">Don&apos;t sync</option>
                                {ledger.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                              </select>
                              <SubmitButton>Save account mapping</SubmitButton>
                            </form>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}

      {!cfg.configured ? (
        <div id="connect-bank" className="card">
          <h2 style={{ marginTop: 0 }}>One-time setup (about 10 minutes)</h2>
          <ol>
            <li>Create an account at <a href="https://enablebanking.com" target="_blank" rel="noreferrer">enablebanking.com</a> and open the Control Panel.</li>
            <li>Register an application. Start with <b>Sandbox</b> to test with a fake bank; create a <b>Production</b> one later for your real accounts. Let the browser generate the key and download the <code>.pem</code> file.</li>
            <li>Redirect URL: any <b>https</b> address, ideally a page on a site you own (a 404 page is fine). After you approve at the bank you land there, and you paste that address into this page.</li>
            <li>Production only: in the Control Panel choose <b>Activate by linking accounts</b> and link your Eurobank (and Revolut, if listed) accounts. That puts the app in restricted mode: it can only read your own linked accounts.</li>
            <li>Move the <code>.pem</code> into <code>finance-tracker/config/</code> and create <code>.env.local</code> with <code>ENABLEBANKING_APP_ID=&lt;your app id&gt;</code>.</li>
            <li>Sandbox: run <code>pnpm dev:sandbox</code> and open <code>http://127.0.0.1:3457/connect</code>. Production: <code>pnpm dev</code>.</li>
          </ol>
          <p className="muted">The key and app id stay on this Mac. They are git-ignored.</p>
        </div>
      ) : (
        <>
          <h2 id="connect-bank">1 · Connect or renew bank access</h2>
          {bankError && <div className="notice">Couldn&apos;t load the bank list: {bankError}</div>}
          <form action={startBankConnection} className="card inline">
            <select name="bank" required defaultValue="" aria-label="Bank">
              <option value="" disabled>Choose a bank</option>
              {banks.map((b) => <option key={`${b.name}|${b.country}`} value={`${b.name}|${b.country}`}>{b.name} ({b.country}){b.beta ? " · beta" : ""}</option>)}
            </select>
            <select name="psu_type" defaultValue="personal" aria-label="Account type">
              <option value="personal">Personal</option>
              <option value="business">Business</option>
            </select>
            <SubmitButton className="primary" pendingLabel="Starting connection…">Connect bank</SubmitButton>
          </form>
          <p className="muted">
            Connect each bank twice if you have both personal and business access there.
            {redirect && <> After approving you&apos;ll land on <code>{redirect}</code>.</>}
          </p>

          <h2 id="finish-connection">2 · Finish bank approval</h2>
          <form action={pasteBankCallback} className="card inline">
            <input name="url" aria-label="Address after bank approval" placeholder="Paste the full address after approval (contains ?code=)" className="grow-input" required />
            <SubmitButton pendingLabel="Finishing connection…">Finish connecting</SubmitButton>
          </form>
        </>
      )}


    </>
  );
}
