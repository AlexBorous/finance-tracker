import type { SqlDatabase } from "./database";

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY,               -- e.g. eurobank-business
  name        TEXT NOT NULL,
  institution TEXT NOT NULL,                  -- eurobank | revolut | revolut-business | other
  scope       TEXT NOT NULL CHECK (scope IN ('personal','business')),
  currency    TEXT NOT NULL DEFAULT 'EUR',
  iban        TEXT
);

CREATE TABLE IF NOT EXISTS transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id    TEXT NOT NULL REFERENCES accounts(id),
  date          TEXT NOT NULL,                -- YYYY-MM-DD
  description   TEXT NOT NULL,
  amount_cents  INTEGER NOT NULL,             -- negative = money out
  currency      TEXT NOT NULL DEFAULT 'EUR',
  scope         TEXT NOT NULL DEFAULT 'unknown' CHECK (scope IN ('personal','business','transfer','unknown')),
  category      TEXT,
  rule_id       TEXT,                         -- which rule categorised it (null = manual or none)
  needs_review  INTEGER NOT NULL DEFAULT 1,
  invoice_id    INTEGER REFERENCES invoices(id),
  note          TEXT,
  source        TEXT NOT NULL,                -- csv:<file> | api:<provider>
  source_hash   TEXT NOT NULL UNIQUE,         -- dedupe across re-imports
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);
CREATE INDEX IF NOT EXISTS idx_tx_review ON transactions(needs_review);
-- Budgets and tax totals filter by category over a date range.
CREATE INDEX IF NOT EXISTS idx_tx_category_date ON transactions(category, date);

CREATE TABLE IF NOT EXISTS clients (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  afm                TEXT NOT NULL,
  doy                TEXT,
  address            TEXT,
  email              TEXT,
  line_description   TEXT NOT NULL,           -- what you bill for
  monthly_net_cents  INTEGER NOT NULL,
  vat_rate           REAL NOT NULL DEFAULT 0.24,
  withholding_rate   REAL NOT NULL DEFAULT 0.20,  -- 20% ΠΦΕ on fees > 300€ to freelancers; confirm per client
  issue_day          INTEGER NOT NULL DEFAULT 28, -- day of month to draft the invoice
  payment_terms_days INTEGER NOT NULL DEFAULT 15,
  active             INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS invoices (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id          TEXT NOT NULL REFERENCES clients(id),
  period             TEXT NOT NULL,           -- YYYY-MM billed
  issue_date         TEXT NOT NULL,
  due_date           TEXT NOT NULL,
  series             TEXT,
  number             TEXT,                    -- assigned by timologio when issued
  line_description   TEXT NOT NULL,
  net_cents          INTEGER NOT NULL,
  vat_cents          INTEGER NOT NULL,
  withholding_cents  INTEGER NOT NULL,
  total_cents        INTEGER NOT NULL,        -- net + vat (invoice total)
  payable_cents      INTEGER NOT NULL,        -- total - withholding (what should hit the bank)
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','paid','cancelled')),
  mark               TEXT,                    -- myDATA MARK once issued
  issued_at          TEXT,
  paid_at            TEXT
  -- One invoice per client and period, except one-off invoices with their own numbers (e.g. two project milestones on one day).
);

CREATE TABLE IF NOT EXISTS bank_connections (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  provider      TEXT NOT NULL DEFAULT 'enablebanking',
  bank          TEXT NOT NULL,                -- ASPSP name, e.g. Eurobank
  country       TEXT NOT NULL,
  psu_type      TEXT NOT NULL,                -- personal | business
  session_id    TEXT UNIQUE,
  valid_until   TEXT,                         -- consent expiry; re-connect before this
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','expired','error')),
  auth_state    TEXT UNIQUE,                  -- random state sent to /auth, used to match the callback
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_sync_at  TEXT,
  last_error    TEXT
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  uid            TEXT PRIMARY KEY,            -- provider account uid
  connection_id  INTEGER NOT NULL REFERENCES bank_connections(id),
  account_id     TEXT REFERENCES accounts(id),-- which ledger account it feeds (null until you choose)
  iban           TEXT,
  name           TEXT,
  currency       TEXT,
  balance_cents  INTEGER,
  balance_date   TEXT
);

CREATE TABLE IF NOT EXISTS audit_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  topic       TEXT NOT NULL,                  -- vat | efka | income-tax | einvoicing | categorisation | other
  question    TEXT NOT NULL,
  context     TEXT,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','sent','answered')),
  answer      TEXT,
  answered_at TEXT,
  transaction_id INTEGER REFERENCES transactions(id)
);

-- Documents read back from AADE myDATA (never sent from here).
CREATE TABLE IF NOT EXISTS mydata_docs (
  mark            TEXT PRIMARY KEY,
  direction       TEXT NOT NULL CHECK (direction IN ('received','transmitted')), -- received = a vendor billed you
  issuer_afm      TEXT NOT NULL,
  issuer_name     TEXT,
  counterpart_afm TEXT,
  counterpart_name TEXT,
  issue_date      TEXT NOT NULL,
  series          TEXT,
  number          TEXT,
  inv_type        TEXT NOT NULL,
  net_cents       INTEGER NOT NULL,
  vat_cents       INTEGER NOT NULL,
  withheld_cents  INTEGER NOT NULL DEFAULT 0,
  gross_cents     INTEGER NOT NULL,
  cancelled       INTEGER NOT NULL DEFAULT 0,
  invoice_id      INTEGER REFERENCES invoices(id),     -- your invoice it corresponds to
  transaction_id  INTEGER REFERENCES transactions(id), -- the payment it corresponds to
  fetched_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mydata_date ON mydata_docs(issue_date);

-- Names and categories you give to the ΑΦΜs that bill you (myDATA only sends the number).
CREATE TABLE IF NOT EXISTS mydata_vendors (
  afm       TEXT PRIMARY KEY,
  name      TEXT,
  category  TEXT NOT NULL DEFAULT 'other_business'
);
-- Monthly spending limits per personal category. every_months > 1 = paid in lumps (rent for 6 months).
CREATE TABLE IF NOT EXISTS budgets (
  category      TEXT PRIMARY KEY,
  monthly_cents INTEGER NOT NULL,
  every_months  INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS mydata_sync (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  last_at    TEXT,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS tax_plans (
  year INTEGER PRIMARY KEY CHECK (year BETWEEN 2020 AND 2100),
  income_cents INTEGER NOT NULL CHECK (income_cents >= 0),
  receipts_cents INTEGER NOT NULL CHECK (receipts_cents >= 0),
  receipts_as_of TEXT NOT NULL,
  regime TEXT NOT NULL CHECK (regime IN ('standard','reduced','exempt')),
  seized_account INTEGER NOT NULL DEFAULT 0 CHECK (seized_account IN (0,1)),
  source_note TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS mobile_devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT,
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS mobile_authorizations (
  code_hash TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  device_name TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mobile_authorizations_expiry ON mobile_authorizations(expires_at);
CREATE TABLE IF NOT EXISTS recurring_payments (
 id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), merchant TEXT NOT NULL,
 name TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), next_due TEXT NOT NULL,
 interval_months INTEGER NOT NULL CHECK(interval_months IN (1,3,6,12)), active INTEGER NOT NULL DEFAULT 1,
 UNIQUE(account_id,merchant)
);
CREATE TABLE IF NOT EXISTS receipts (
 id TEXT PRIMARY KEY, transaction_id INTEGER REFERENCES transactions(id), filename TEXT NOT NULL,
 content_type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, object_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_receipts_tx ON receipts(transaction_id);
CREATE TABLE IF NOT EXISTS alert_dismissals (
  alert_key TEXT PRIMARY KEY,
  dismissed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** Columns added after the first schema. Each runs once (skipped if the column exists). */
const ADDED_COLUMNS: [table: string, column: string, ddl: string][] = [
  ["mobile_devices", "expires_at", "TEXT"],
  ["transactions", "revision", "INTEGER NOT NULL DEFAULT 0"],
  ["bank_accounts", "balance_sync_at", "TEXT"],
  ["bank_accounts", "balance_error", "TEXT"],
  ["mydata_vendors", "vat_treatment", "TEXT NOT NULL DEFAULT 'review' CHECK (vat_treatment IN ('review','deductible','blocked'))"],
  ["clients", "item_code", "TEXT"],
  ["clients", "remarks_template", "TEXT"],
  ["clients", "withholding_label", "TEXT"],
  ["clients", "bill_in_arrears", "INTEGER NOT NULL DEFAULT 0"],
  ["clients", "amount_varies", "INTEGER NOT NULL DEFAULT 0"],
  ["clients", "net_schedule", "TEXT"],         // JSON {"YYYY-MM": net €}
  ["clients", "hourly_rate_cents", "INTEGER"],  // billed by the hour: net = hours × rate
  ["invoices", "hours", "REAL"],
  ["audit_items", "discarded_at", "TEXT"],      // set when you discard a question; it can be restored
  ["invoices", "remarks", "TEXT"],
  ["transactions", "external_ref", "TEXT"],   // provider reference; set on API rows and on CSV rows they matched
];

/** Older databases had UNIQUE (client_id, period) on invoices; one-off clients bill twice a month, so relax it. */
function relaxInvoiceUnique(db: SqlDatabase) {
  const sql = (db.prepare("SELECT sql FROM sqlite_master WHERE name = 'invoices'").get() as { sql: string } | undefined)?.sql ?? "";
  if (!/UNIQUE \(client_id, period\)/.test(sql)) return;
  const cols = (db.prepare("PRAGMA table_info(invoices)").all() as { name: string }[]).map((c) => c.name).join(", ");
  const newSql = sql.replace(/,\s*UNIQUE \(client_id, period\)\s*\)\s*$/, "\n)").replace("CREATE TABLE invoices", "CREATE TABLE invoices_new");
  db.pragma("foreign_keys = OFF");
  db.transaction(() => {
    db.exec(newSql);
    db.exec(`INSERT INTO invoices_new (${cols}) SELECT ${cols} FROM invoices`);
    db.exec("DROP TABLE invoices");
    db.exec("ALTER TABLE invoices_new RENAME TO invoices");
  })();
  db.pragma("foreign_keys = ON");
}

export function migrate(db: SqlDatabase) {
  relaxInvoiceUnique(db);
  for (const [table, column, ddl] of ADDED_COLUMNS) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
  // Drafts (no number yet) stay one per client+period; numbered invoices are unique by number.
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_client_period_number ON invoices(client_id, period, COALESCE(number, ''))");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_external_ref ON transactions(external_ref) WHERE external_ref IS NOT NULL");
}
