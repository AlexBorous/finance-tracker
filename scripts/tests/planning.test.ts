import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finance-planning-test-"));
process.env.FINANCE_DB = path.join(dir, "test.db");
const { getDb } = await import("../../lib/db");
const db = getDb();
const {
  cashPlan,
  saveCashInputs,
  saveRecurring,
  recurringSuggestions,
  recurringIssues,
  merchantIdentity,
  nextMonth,
} = await import("../../lib/planning");
const { editTransaction } = await import("../../lib/transaction-edit");
const { databaseSnapshot, restoreSnapshot, snapshotHash } = await import(
  "../../lib/backup"
);
const { receiptType } = await import("../../lib/receipts");
const { PATCH } = await import("../../app/api/mobile/transaction/route");
const { createMobileDevice } = await import("../../lib/mobile");
const Database = (await import("better-sqlite3")).default;
try {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Europe/Athens",
  });
  db.prepare(
    "INSERT INTO accounts(id,name,institution,scope) VALUES ('test','Test','other','personal')",
  ).run();
  db.prepare(
    "INSERT INTO bank_connections(bank,country,psu_type,status,last_sync_at) VALUES ('Test','GR','personal','active',datetime('now'))",
  ).run();
  db.prepare(
    "INSERT INTO bank_accounts(uid,connection_id,account_id,balance_cents,balance_date) VALUES ('uid',1,'test',100000,?)",
  ).run(today);
  assert.equal(
    cashPlan().availableCents,
    null,
    "Unknown tax reserve must not become zero",
  );
  saveCashInputs({
    taxReserveCents: 20000,
    bufferCents: 10000,
    note: "Confirmed reserve",
  });
  assert.equal(cashPlan().availableCents, 70000);
  assert.equal(cashPlan().stale, false);
  saveRecurring({
    id: "bill",
    accountId: "test",
    merchant: merchantIdentity("Subscription"),
    name: "Subscription",
    amountCents: 1000,
    nextDue: today,
    intervalMonths: 1,
  });
  const planned = cashPlan();
  assert.equal(
    planned.availableCents,
    70000 - planned.upcoming.length * 1000,
    "30-day plan includes all due occurrences, including boundary",
  );
  db.prepare(
    "UPDATE bank_accounts SET balance_cents=NULL WHERE uid='uid'",
  ).run();
  assert.equal(cashPlan().availableCents, null);
  db.prepare(
    "UPDATE bank_accounts SET balance_cents=100000,balance_date='2020-01-01' WHERE uid='uid'",
  ).run();
  assert.equal(cashPlan().stale, true);
  db.prepare(
    "INSERT INTO bank_accounts(uid,connection_id,account_id,balance_cents,balance_date) VALUES ('duplicate',1,'test',100000,?)",
  ).run(today);
  assert.equal(
    cashPlan().balancesCents,
    null,
    "Do not sum duplicate mapped accounts",
  );
  db.prepare("DELETE FROM bank_accounts WHERE uid='duplicate'").run();
  assert.equal(nextMonth("2026-01-31"), "2026-02-28");
  assert.throws(() =>
    saveCashInputs({ taxReserveCents: -1, bufferCents: 0, note: "" }),
  );
  const insert = db.prepare(
    "INSERT INTO transactions(account_id,date,description,amount_cents,scope,source,source_hash) VALUES ('test',?,?,?,'personal','test',?)",
  );
  for (const [i, date] of ["2026-08-10", "2026-09-10", "2026-10-10"].entries())
    insert.run(date, "Streaming", -1500, "pattern" + i);
  assert.equal(recurringSuggestions("2026-10-15").length, 1);
  saveRecurring({
    id: "stream",
    accountId: "test",
    merchant: merchantIdentity("Streaming"),
    name: "Streaming",
    amountCents: 1500,
    nextDue: "2026-11-10",
    intervalMonths: 1,
  });
  assert.equal(recurringSuggestions("2026-10-15").length, 0);
  insert.run("2026-11-10", "Streaming", -2000, "higher");
  insert.run("2026-11-11", "Streaming", -2000, "duplicate");
  assert.ok(
    recurringIssues("2026-11-12").some((i) => i.key.startsWith("price:")),
  );
  assert.ok(
    recurringIssues("2026-11-12").some((i) => i.key.startsWith("duplicate:")),
  );
  const tx = db
    .prepare("SELECT id,revision FROM transactions LIMIT 1")
    .get() as { id: number; revision: number };
  editTransaction({
    ...tx,
    category: "software",
    note: "A note",
    askAccountant: true,
  });
  assert.throws(
    () => editTransaction({ ...tx, note: "stale" }),
    /changed elsewhere/,
  );
  assert.equal(
    (
      db.prepare("SELECT scope FROM transactions WHERE id=?").get(tx.id) as {
        scope: string;
      }
    ).scope,
    "business",
  );
  editTransaction({ id: tx.id, revision: 1, askAccountant: true });
  assert.equal(
    (db.prepare("SELECT COUNT(*) AS n FROM audit_items").get() as { n: number })
      .n,
    1,
  );
  const device = createMobileDevice("test");
  assert.equal(
    (
      await PATCH(
        new Request("https://finance.test/api/mobile/transaction", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await PATCH(
        new Request("https://finance.test/api/mobile/transaction", {
          method: "PATCH",
          headers: {
            authorization: "Bearer " + device.token,
            "content-type": "text/plain",
          },
          body: "{}",
        }),
      )
    ).status,
    415,
  );
  assert.equal(
    (
      await PATCH(
        new Request("https://finance.test/api/mobile/transaction", {
          method: "PATCH",
          headers: {
            authorization: "Bearer " + device.token,
            "content-type": "application/json",
          },
          body: JSON.stringify({ id: tx.id, revision: 0, note: "stale" }),
        }),
      )
    ).status,
    409,
  );
  assert.equal(receiptType(Buffer.from("%PDF-1.7\n")), "application/pdf");
  assert.throws(() => receiptType(Buffer.from("<script>alert(1)</script>")));
  const snapshot = databaseSnapshot(db);
  const recovery = new Database(path.join(dir, "recovery.db"));
  recovery.pragma("foreign_keys=ON");
  try {
    const counts = restoreSnapshot(recovery, snapshot);
    assert.equal(counts.transactions, 5);
    assert.equal(counts.audit_items, 1);
    const restored = databaseSnapshot(recovery);
    for (const t of snapshot.tables)
      assert.deepEqual(
        restored.tables.find((x) => x.name === t.name),
        t,
      );
    assert.throws(() => restoreSnapshot(recovery, snapshot), /empty/);
  } finally {
    recovery.close();
  }
  console.log(
    "Cash planning, null/stale/duplicate balances, recurring patterns, charge flags, optimistic writes, file validation and full SQLite recovery: ok",
  );
} finally {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
