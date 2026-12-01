/** Offline regression checks; always uses a fresh temporary database. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { athensDate, parsePlan, receiptPosition, type TaxPlan } from "../../lib/tax-plan";

const base: TaxPlan = { year: 2026, income_cents: 4_000_000, receipts_cents: 900_000,
  receipts_as_of: "2026-11-11", regime: "standard", seized_account: 0, source_note: "Reconciled banks" };
const position = receiptPosition(base, "2026-11-11");
assert.equal(position.target, 1_200_000);
assert.equal(position.gap, 300_000);
assert.equal(position.extraTax, 66_000);
assert.equal(position.daysLeft, 51);
assert.equal(position.perDay, 5883);
assert.equal(position.coverage, 75);
assert.equal(receiptPosition({ ...base, income_cents: 10_000_000 }, "2026-11-11").target, 2_000_000);
assert.equal(receiptPosition({ ...base, regime: "reduced" }, "2026-11-11").target, 800_000);
assert.equal(receiptPosition({ ...base, regime: "exempt" }, "2026-11-11").extraTax, 0);
assert.equal(receiptPosition({ ...base, seized_account: 1 }, "2026-11-11").target, 500_000);
assert.equal(receiptPosition({ ...base, receipts_cents: 1_300_000 }, "2026-11-11").surplus, 100_000);
assert.equal(receiptPosition({ ...base, receipts_cents: 1_300_000 }, "2026-11-11").extraTax, 0);
assert.equal(receiptPosition(base, "2026-12-31").daysLeft, 1);
assert.equal(receiptPosition(base, "2027-01-01").perDay, null);
assert.equal(receiptPosition(base, "2027-01-01").ended, true);
assert.equal(receiptPosition({ ...base, year: 2024 }, "2023-12-31").daysLeft, 366);
assert.equal(receiptPosition({ ...base, year: 2027 }, "2027-01-01").rulesReviewed, false);
assert.equal(athensDate(new Date("2026-12-31T22:30:00Z")), "2027-01-01");

function form(overrides: Record<string, string> = {}) {
  const result = new FormData();
  for (const [key, value] of Object.entries({ year: "2026", income: "40000.00", receipts: "9000,00",
    receipts_as_of: "2026-11-11", regime: "standard", source_note: "Banks reconciled", ...overrides })) result.set(key, value);
  return result;
}
assert.equal(parsePlan(form(), "2026-11-11").receipts_cents, 900_000);
assert.equal(parsePlan(form({ income: "0" }), "2026-11-11").income_cents, 0);
for (const income of ["", "-1", "NaN", "Infinity", "1e6", "1.234,56", "12.345", "1000000000"]) {
  assert.throws(() => parsePlan(form({ income }), "2026-11-11"));
}
for (const date of ["2026-02-30", "2026-13-01", "2025-12-31", "2026-11-12", ""]) {
  assert.throws(() => parsePlan(form({ receipts_as_of: date }), "2026-11-11"));
}
assert.throws(() => parsePlan(form({ regime: "made-up" }), "2026-11-11"));
assert.throws(() => parsePlan(form({ source_note: "" }), "2026-11-11"));
assert.throws(() => parsePlan(form({ year: "2019" }), "2026-11-11"));

async function databaseChecks() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finance-tax-test-"));
  process.env.FINANCE_DB = path.join(dir, "test.db");
  const { getDb } = await import("../../lib/db");
  const { getTaxPlan, saveTaxPlan, taxHealth, withholdingFor } = await import("../../lib/tax-metrics");
  const db = getDb();
  try {
    assert.equal(getTaxPlan(2026), undefined);
    saveTaxPlan(base);
    assert.equal(getTaxPlan(2026)?.income_cents, base.income_cents);
    saveTaxPlan({ ...base, income_cents: 5_000_000 });
    assert.equal(getTaxPlan(2026)?.income_cents, 5_000_000);
    assert.equal((db.prepare("SELECT COUNT(*) n FROM tax_plans").get() as { n: number }).n, 1);
    assert.equal(getTaxPlan(2025), undefined);
    db.exec(`INSERT INTO clients(id,name,afm,line_description,monthly_net_cents) VALUES ('test','Test','123','Services',100000);
      INSERT INTO accounts(id,name,institution,scope) VALUES ('test','Test','other','business');
      INSERT INTO invoices(client_id,period,issue_date,due_date,line_description,net_cents,vat_cents,withholding_cents,total_cents,payable_cents,status)
      VALUES ('test','2026-10','2026-10-01','2026-10-15','Services',100000,24000,20000,124000,104000,'issued');
      INSERT INTO invoices(client_id,period,issue_date,due_date,line_description,net_cents,vat_cents,withholding_cents,total_cents,payable_cents,status)
      VALUES ('test','2026-11','2026-11-01','2026-11-30','Services',100000,24000,20000,124000,104000,'draft');`);
    const doc = db.prepare(`INSERT INTO mydata_docs(mark,direction,issuer_afm,issue_date,inv_type,net_cents,vat_cents,withheld_cents,gross_cents,cancelled,invoice_id)
      VALUES (?,?,'123','2026-10-01',?,100000,24000,20000,124000,?,?)`);
    doc.run('linked','transmitted','2.1',0,1);
    doc.run('extra','transmitted','2.1',0,null);
    doc.run('credit','transmitted','5.1',0,null);
    doc.run('cancelled','transmitted','2.1',1,null);
    doc.run('purchase','received','1.1',0,null);
    doc.run('purchase-credit','received','5.1',0,null);
    assert.equal(withholdingFor('2026-01-01','2026-12-31'), 20000);
    assert.equal(withholdingFor('2025-01-01','2025-12-31'), 0);
    const tx = db.prepare(`INSERT INTO transactions(account_id,date,description,amount_cents,currency,scope,category,needs_review,source,source_hash)
      VALUES ('test',?,'Test',?,?,?, ?,?,'test',?)`);
    tx.run('2026-10-05', -25000,'EUR','business','efka',0,'efka');
    tx.run('2026-10-06', 5000,'EUR','business','efka',0,'efka-refund');
    tx.run('2026-10-05', -30000,'USD','business','efka',0,'foreign-efka');
    tx.run('2026-10-07', -10000,'EUR','unknown',null,1,'review');
    tx.run('2026-10-07', -50000,'USD','unknown',null,1,'foreign-review');
    tx.run('2025-10-07', -10000,'EUR','unknown',null,1,'other-year');
    const health = taxHealth(2026, '2026-11-11');
    assert.equal(health.unpaid.count, 1);
    assert.equal(health.unpaid.cents, 104000);
    assert.equal(health.unpaid.overdue, 104000);
    assert.equal(health.efka, 20000);
    assert.equal(health.review.count, 2);
    assert.equal(health.review.cents, 10000);
    assert.equal(health.review.foreignCount, 1);
    assert.equal(health.paymentEvidence.count, 1);
    assert.equal(health.unclassified, 2);
    assert.equal(health.bankCoverage.first, '2026-10-05');
    assert.equal(taxHealth(2027, '2026-11-11').unpaid.count, 0);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
databaseChecks().then(() => console.log("tax planning and metrics: ok")).catch((error) => { console.error(error); process.exitCode = 1; });
