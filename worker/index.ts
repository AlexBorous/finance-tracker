import { restoreSnapshot, snapshotHash, type Snapshot } from "../lib/backup";
import { createVerifiedBackup } from "./backup";
import {
  GET as mobilePlanning,
  POST as mobilePlanUpdate,
} from "../app/api/mobile/planning/route";
import { PATCH as mobileEdit } from "../app/api/mobile/transaction/route";
import {
  GET as mobileReceipts,
  POST as mobileReceiptUpload,
} from "../app/api/mobile/receipts/route";
import {
  GET as receiptDownload,
  POST as receiptUpload,
} from "../app/api/receipts/route";
import { DurableObject } from "cloudflare:workers";
import app from "vinext/server/fetch-handler";
import { createHash, timingSafeEqual } from "node:crypto";
import { parseClientsConfig, syncClients } from "../lib/clients";
import { verifyAccessToken } from "../lib/access";
import { SCHEMA, migrate } from "../lib/db-schema";
import { createDatabase } from "./sqlite";
import { workspaceContext } from "./context";
import { getAppConfig } from "../lib/enablebanking";
import { syncAll } from "../lib/banksync";
import { myDataConfigured, syncMyData } from "../lib/mydata";
import { draftInvoicesForPeriod, matchInvoicePayments } from "../lib/invoices";
import { athensDate } from "../lib/tax-plan";
import { GET as mobileDashboard } from "../app/api/mobile/dashboard/route";
import { GET as mobileTransactions } from "../app/api/mobile/transactions/route";
import { POST as mobileToken } from "../app/api/mobile/token/route";
import { DELETE as mobileSession } from "../app/api/mobile/session/route";

interface Env extends Omit<Cloudflare.Env, "WORKSPACE"> {
  WORKSPACE: DurableObjectNamespace<FinanceWorkspace>;
  MIGRATION_TOKEN?: string;
  /** config/clients.json, sent as a secret by `pnpm deploy:cloud`. */
  CLIENTS_CONFIG?: string;
}
interface MigrationData {
  tables: {
    name: string;
    columns: string[];
    rows: (string | number | null)[][];
  }[];
  config: Record<string, unknown>;
}
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export class FinanceWorkspace extends DurableObject<Env> {
  private db;
  private backupRunning?: Promise<unknown>;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.db = createDatabase(ctx.storage);
    ctx.storage.transactionSync(() => {
      this.db.exec(SCHEMA);
      migrate(this.db);
      this.db.exec(
        "CREATE TABLE IF NOT EXISTS workspace_config(name TEXT PRIMARY KEY, value TEXT NOT NULL)",
      );
    });
  }
  /**
   * Applies the clients list sent with the last deploy, once per change, so a deploy is all it takes.
   * An invalid list is logged and skipped; the workspace keeps its current clients.
   */
  private checkedClients?: string;
  private applyDeployedClients() {
    const raw = this.env.CLIENTS_CONFIG;
    if (!raw || this.checkedClients === raw) return;
    this.checkedClients = raw;
    if (!this.db.prepare("SELECT 1 FROM workspace_config WHERE name = 'migration.complete'").get()) {
      this.checkedClients = undefined; // first data import still pending; try again on the next request
      return;
    }
    const hash = createHash("sha256").update(raw).digest("hex");
    const applied = this.db.prepare("SELECT value FROM workspace_config WHERE name = 'clients.deployed'").get() as { value: string } | undefined;
    if (applied?.value === hash) return;
    try {
      syncClients(parseClientsConfig(JSON.parse(raw)));
      this.db.prepare("INSERT INTO workspace_config(name,value) VALUES ('clients.deployed',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(hash);
    } catch (error) {
      console.error("Deployed clients list was not applied:", (error as Error).message);
    }
  }
  async fetch(request: Request): Promise<Response> {
    return workspaceContext.run(
      { db: this.db, files: this.env.FINANCE_FILES },
      async () => {
        this.applyDeployedClients();
        if (new URL(request.url).pathname === "/__migration") {
          if (request.method !== "POST")
            return new Response(null, { status: 405 });
          const text = await request.text();
          if (text.length > 10_000_000)
            return new Response(null, { status: 413 });
          const data = JSON.parse(text) as MigrationData;
          const counts = this.ctx.storage.transactionSync(() => {
            if (
              this.db
                .prepare(
                  "SELECT 1 FROM workspace_config WHERE name='migration.complete'",
                )
                .get()
            )
              throw new Error("Workspace already imported.");
            if (
              (
                this.db
                  .prepare("SELECT COUNT(*) AS n FROM transactions")
                  .get() as { n: number }
              ).n
            )
              throw new Error("Refusing to replace existing records.");
            this.db.pragma("defer_foreign_keys = ON");
            const tables = new Set(
              (
                this.db
                  .prepare(
                    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__cf_%'",
                  )
                  .all() as { name: string }[]
              ).map((row) => row.name),
            );
            const result: Record<string, number> = {};
            for (const table of data.tables) {
              if (
                !tables.has(table.name) ||
                !/^[a-z_]+$/.test(table.name) ||
                table.name === "workspace_config"
              )
                throw new Error("Invalid migration table.");
              const columns = new Set(
                (
                  this.db
                    .prepare(`PRAGMA table_info("${table.name}")`)
                    .all() as { name: string }[]
                ).map((row) => row.name),
              );
              if (
                !table.columns.length ||
                table.columns.some(
                  (name) => !columns.has(name) || !/^[a-z_]+$/.test(name),
                )
              )
                throw new Error("Invalid migration column.");
              const insert = this.db.prepare(
                `INSERT INTO "${table.name}" (${table.columns.map((name) => `"${name}"`).join(",")}) VALUES (${table.columns.map(() => "?").join(",")})`,
              );
              for (const row of table.rows) {
                if (row.length !== table.columns.length)
                  throw new Error("Invalid migration row.");
                insert.run(...row);
              }
              result[table.name] = table.rows.length;
            }
            if (
              this.db.pragma("foreign_key_check") instanceof Array &&
              (this.db.pragma("foreign_key_check") as unknown[]).length
            )
              throw new Error("Migration references invalid records.");
            for (const name of [
              "settings",
              "accounts",
              "clients",
              "rules.local",
            ]) {
              if (!(name in data.config))
                throw new Error("Missing workspace configuration.");
              this.db
                .prepare(
                  "INSERT INTO workspace_config(name,value) VALUES (?,?)",
                )
                .run(name, JSON.stringify(data.config[name]));
            }
            this.db
              .prepare(
                "INSERT INTO workspace_config(name,value) VALUES ('migration.complete',?)",
              )
              .run(JSON.stringify(new Date().toISOString()));
            return result;
          });
          return Response.json(
            { imported: counts },
            { headers: privateHeaders },
          );
        }
        // Dispatch native API requests directly, outside the RSC action dispatcher.
        // Otherwise a forged Next-Action header could reach browser-only actions.
        const nativePath = new URL(request.url).pathname;
        if (nativePath === "/api/mobile/planning")
          return request.method === "GET"
            ? mobilePlanning(request)
            : mobilePlanUpdate(request);
        if (nativePath === "/api/mobile/transaction")
          return mobileEdit(request);
        if (nativePath === "/api/mobile/receipts")
          return request.method === "GET"
            ? mobileReceipts(request)
            : mobileReceiptUpload(request);
        if (nativePath === "/api/receipts")
          return request.method === "GET"
            ? receiptDownload(request)
            : receiptUpload(request);
        if (nativePath === "/api/workspace/backup") {
          if (!["GET", "POST"].includes(request.method))
            return new Response(null, {
              status: 405,
              headers: { Allow: "GET, POST" },
            });
          if (request.method === "POST") {
            try {
              await this.backup();
              return Response.redirect(
                new URL("/recovery?created=1", request.url),
                303,
              );
            } catch {
              return Response.redirect(
                new URL(
                  "/recovery?error=Backup+failed.+The+previous+verified+snapshot+is+unchanged.",
                  request.url,
                ),
                303,
              );
            }
          }
          const row = this.db
            .prepare("SELECT value FROM app_settings WHERE key='backup-status'")
            .get() as { value: string } | undefined;
          if (!row || !this.env.FINANCE_FILES)
            return new Response(null, { status: 404 });
          const status = JSON.parse(row.value),
            object = await this.env.FINANCE_FILES.get(status.key);
          if (!object) return new Response(null, { status: 404 });
          return new Response(object.body, {
            headers: {
              "Content-Type": "application/json",
              "Content-Disposition":
                'attachment; filename="finance-backup.json"',
            },
          });
        }
        if (nativePath === "/api/mobile/token" && request.method === "POST")
          return mobileToken(request);
        if (nativePath === "/api/mobile/dashboard" && request.method === "GET")
          return mobileDashboard(request);
        if (
          nativePath === "/api/mobile/transactions" &&
          request.method === "GET"
        )
          return mobileTransactions(request);
        if (nativePath === "/api/mobile/session" && request.method === "DELETE")
          return mobileSession(request);
        // Rendering and actions execute inside the workspace's database context.
        return app.fetch(request, this.env, {
          waitUntil: (promise: Promise<unknown>) => this.ctx.waitUntil(promise),
        });
      },
    );
  }
  async backup() {
    if (this.backupRunning) return this.backupRunning;
    if (!this.env.FINANCE_FILES)
      throw new Error("Document storage not configured.");
    this.backupRunning = (async () => {
      const scratch = this.env.WORKSPACE.getByName(
        "recovery-check:" + crypto.randomUUID(),
      );
      const status = await createVerifiedBackup(
        this.db,
        this.env.FINANCE_FILES!,
        scratch,
      );
      this.db
        .prepare(
          "INSERT INTO app_settings(key,value) VALUES ('backup-status',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')",
        )
        .run(JSON.stringify(status));
      return status;
    })();
    try {
      const result = await this.backupRunning;
      this.db
        .prepare("DELETE FROM app_settings WHERE key='backup-error'")
        .run();
      return result;
    } catch (error) {
      this.db
        .prepare(
          "INSERT INTO app_settings(key,value) VALUES ('backup-error',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        )
        .run(JSON.stringify({ at: new Date().toISOString() }));
      throw error;
    } finally {
      this.backupRunning = undefined;
    }
  }
  async verifySnapshot(snapshot: Snapshot, expectedHash: string) {
    // Refuse every non-empty database before entering the cleanup block.
    const tables = this.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__cf_%'",
      )
      .all() as { name: string }[];
    for (const table of tables) {
      if (
        !/^[a-z_]+$/.test(table.name) ||
        this.db.prepare(`SELECT 1 FROM "${table.name}" LIMIT 1`).get()
      )
        throw new Error("Recovery target is not empty.");
    }
    try {
      if (snapshotHash(snapshot) !== expectedHash)
        throw new Error("Snapshot checksum mismatch.");
      return restoreSnapshot(this.db, snapshot);
    } finally {
      await this.ctx.storage.deleteAll();
    }
  }
  async nightly() {
    return workspaceContext.run(
      { db: this.db, files: this.env.FINANCE_FILES },
      async () => {
        this.applyDeployedClients();
        const today = athensDate();
        if (
          !this.db
            .prepare(
              "SELECT 1 FROM workspace_config WHERE name='migration.complete'",
            )
            .get()
        )
          return;
        const prior = this.db
          .prepare("SELECT value FROM app_settings WHERE key='backup-status'")
          .get() as { value: string } | undefined;
        let backupFailed = false;
        if (
          this.env.FINANCE_FILES &&
          (!prior ||
            athensDate(new Date(JSON.parse(prior.value).createdAt)) !== today)
        ) {
          try {
            await this.backup();
          } catch (error) {
            logFailure("backup", error);
            backupFailed = true;
          }
        }
        const hour = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Athens",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date());
        if (hour !== "07") {
          if (backupFailed) throw new Error("Daily backup failed.");
          return;
        }
        const done = this.db
          .prepare(
            "SELECT value FROM workspace_config WHERE name='nightly.complete'",
          )
          .get() as { value: string } | undefined;
        if (done?.value === today) return;
        let failed = backupFailed;
        if (getAppConfig().configured) {
          try {
            await syncAll();
            failed ||= Boolean(
              this.db
                .prepare(
                  "SELECT 1 FROM bank_connections WHERE last_error IS NOT NULL AND status IN ('active','expired','error') LIMIT 1",
                )
                .get(),
            );
          } catch (error) {
            logFailure("bank-sync", error);
            failed = true;
          }
        }
        if (myDataConfigured()) {
          try {
            await syncMyData(`${today.slice(0, 4)}-01-01`, today);
            this.db
              .prepare(
                "INSERT INTO mydata_sync(id,last_at,last_error) VALUES (1,datetime('now'),NULL) ON CONFLICT(id) DO UPDATE SET last_at=excluded.last_at,last_error=NULL",
              )
              .run();
          } catch (error) {
            logFailure("mydata-sync", error);
            failed = true;
            this.db
              .prepare(
                "INSERT INTO mydata_sync(id,last_error) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET last_error=excluded.last_error",
              )
              .run("Scheduled myDATA sync failed; retry from the AADE page.");
          }
        }
        draftInvoicesForPeriod();
        matchInvoicePayments();
        if (!failed)
          this.db
            .prepare(
              "INSERT INTO workspace_config(name,value) VALUES ('nightly.complete',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value",
            )
            .run(today);
        console.log(
          JSON.stringify({ event: "nightly.completed", date: today, failed }),
        );
        if (failed)
          throw new Error("One or more scheduled finance syncs failed.");
      },
    );
  }
}

/** Scheduled steps keep going after a failure; the cause goes to the Worker logs. */
function logFailure(step: string, error: unknown) {
  console.error(JSON.stringify({ event: "nightly.failed", step, message: error instanceof Error ? error.message : String(error) }));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__migration") {
      const token =
        request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
      const expected = env.MIGRATION_TOKEN ?? "";
      if (
        !expected ||
        token.length !== expected.length ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
      )
        return new Response(null, { status: 404, headers: privateHeaders });
      return env.WORKSPACE.getByName(env.OWNER_EMAIL).fetch(request);
    }
    // Native clients use their own expiring device credentials; no browser cookies.
    // Every exposed route authenticates a device or a one-use PKCE code itself.
    const mobileMethods: Record<string, string[]> = {
      "/api/mobile/token": ["POST"],
      "/api/mobile/dashboard": ["GET"],
      "/api/mobile/transactions": ["GET"],
      "/api/mobile/session": ["DELETE"],
      "/api/mobile/planning": ["GET", "POST"],
      "/api/mobile/transaction": ["PATCH"],
      "/api/mobile/receipts": ["GET", "POST"],
    };
    if (url.pathname.startsWith("/api/mobile/")) {
      const method = mobileMethods[url.pathname];
      if (!method)
        return Response.json(
          { error: "Not found." },
          { status: 404, headers: privateHeaders },
        );
      if (!method.includes(request.method))
        return Response.json(
          { error: "Method not allowed." },
          {
            status: 405,
            headers: { ...privateHeaders, Allow: method.join(", ") },
          },
        );
      // JSON-only mutation endpoints do not allow CORS or cookie authentication.
      const response = await env.WORKSPACE.getByName(env.OWNER_EMAIL).fetch(
        request,
      );
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(privateHeaders))
        headers.set(name, value);
      return new Response(response.body, { status: response.status, headers });
    }
    const token =
      request.headers.get("Cf-Access-Jwt-Assertion") ||
      request.headers
        .get("cookie")
        ?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1];
    try {
      await verifyAccessToken(token ?? "", {
        issuer: env.ACCESS_ISSUER,
        audience: env.ACCESS_AUDIENCE,
        email: env.OWNER_EMAIL,
      });
    } catch {
      return Response.json(
        { error: "Authentication required." },
        { status: 401, headers: privateHeaders },
      );
    }
    // Authenticated writes must come from this app, including server actions.
    if (
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      request.headers.get("origin") !== url.origin
    ) {
      return Response.json(
        { error: "Invalid request origin." },
        { status: 403, headers: privateHeaders },
      );
    }
    let response: Response;
    if (url.pathname === "/mobile/download") {
      if (!env.FINANCE_FILES)
        return new Response("Download is not available yet.", {
          status: 503,
          headers: privateHeaders,
        });
      const file = await env.FINANCE_FILES.get("releases/finance.apk");
      if (!file)
        return new Response("Download is not available yet.", {
          status: 404,
          headers: privateHeaders,
        });
      return new Response(file.body, {
        headers: {
          ...privateHeaders,
          "Content-Type": "application/vnd.android.package-archive",
          "Content-Disposition": 'attachment; filename="finance.apk"',
          "Content-Length": String(file.size),
        },
      });
    }
    if (url.pathname.startsWith("/_next/static/"))
      response = await env.ASSETS.fetch(request);
    else {
      const forwarded = new Headers(request.headers);
      forwarded.set("Host", url.host);
      forwarded.set("X-Forwarded-Host", url.host);
      forwarded.set("X-Forwarded-Proto", url.protocol.slice(0, -1));
      response = await env.WORKSPACE.getByName(env.OWNER_EMAIL).fetch(
        new Request(request, { headers: forwarded }),
      );
    }
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(privateHeaders))
      headers.set(name, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
  async scheduled(_event: ScheduledController, env: Env) {
    await env.WORKSPACE.getByName(env.OWNER_EMAIL).nightly();
  },
};
