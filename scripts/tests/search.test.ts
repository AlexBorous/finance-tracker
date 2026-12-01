/** Search regression checks. Uses only a temporary SQLite database. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finance-search-test-"));
  process.env.FINANCE_DB = path.join(dir, "test.db");
  const { getDb } = await import("../../lib/db");
  const { searchFinance } = await import("../../lib/search");
  const db = getDb();
  try {
    db.exec(`INSERT INTO accounts(id,name,institution,scope) VALUES ('test','Eurobank','eurobank','personal');
      INSERT INTO clients(id,name,afm,line_description,monthly_net_cents) VALUES ('test','Δοκιμή Client','001234567','Services',100000);
      INSERT INTO invoices(client_id,period,issue_date,due_date,line_description,number,mark,net_cents,vat_cents,withholding_cents,total_cents,payable_cents,status)
      VALUES ('test','2026-10','2026-10-01','2026-10-15','Services','INV-42','400001234567',100000,24000,20000,124000,104000,'issued');
      INSERT INTO audit_items(topic,question,answer,status) VALUES ('vat','Ερώτηση ΦΠΑ','Confirmed deduction','answered');
      INSERT INTO mydata_docs(mark,direction,issuer_afm,issuer_name,issue_date,inv_type,net_cents,vat_cents,gross_cents)
      VALUES ('400009876543','received','009876543','Εταιρεία','2026-10-01','1.1',10000,2400,12400);`);
    const tx = db.prepare(`INSERT INTO transactions(account_id,date,description,amount_cents,source,source_hash) VALUES ('test','2026-10-02',?,?,'test',?)`);
    tx.run('Καφές shop',-2500,'coffee');
    tx.run('100% literal_special',-5000,'wildcards');
    assert.equal(searchFinance('καφες').transactions[0]?.description, 'Καφές shop');
    assert.equal(searchFinance('25').transactions.length, 1);
    assert.equal(searchFinance('25,00').transactions.length, 1);
    assert.equal(searchFinance('25.00').transactions.length, 1);
    assert.equal(searchFinance('ΔΟΚΙΜΗ').invoices.length, 1);
    assert.equal(searchFinance('001234567').invoices.length, 1);
    assert.equal(searchFinance('INV-42').invoices.length, 1);
    assert.equal(searchFinance('400001234567').invoices.length, 1);
    assert.equal(searchFinance('εταιρεια').documents.length, 1);
    assert.equal(searchFinance('ερωτηση').questions.length, 1);
    assert.equal(searchFinance('deduction').questions.length, 1);
    assert.equal(searchFinance('%').transactions.length, 1);
    assert.equal(searchFinance('_').transactions.length, 1);
    assert.equal(searchFinance("' OR 1=1 --").transactions.length, 0);
    assert.equal(searchFinance('year end').pages[0]?.href, '/aade');
    assert.equal(searchFinance('ααδε').pages[0]?.href, '/aade');
    assert.ok(searchFinance('').pages.length >= 8);
    assert.equal(searchFinance('').transactions.length, 0);
    assert.equal(searchFinance('x'.repeat(200)).query.length, 160);
    for (let index=0; index<25; index++) tx.run('Coffee repeated',-100,index.toString());
    assert.equal(searchFinance('Coffee repeated').transactions.length,20);
    console.log('Global search: Greek names, amounts, records, literal queries, result limits: ok');
  } finally { db.close(); fs.rmSync(dir,{ recursive:true, force:true }); }
}
main().catch((error) => { console.error(error); process.exitCode=1; });
