/** The business-cost classification must never imply a VAT deduction. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-vat-ledger-test-'));
 process.env.FINANCE_DB=path.join(dir,'test.db');
 const {getDb}=await import('../../lib/db');
 const {vatSnapshot}=await import('../../lib/vat-ledger');
 const {businessPurchaseHighlights}=await import('../../lib/stats');
 const db=getDb();
 try{
  const vendor=db.prepare('INSERT INTO mydata_vendors(afm,name,category,vat_treatment) VALUES (?,?,?,?)');
  vendor.run('car','Car','vehicle_lease','blocked');vendor.run('equipment','Equipment','hardware','deductible');vendor.run('personal','Personal','dining','review');
  const doc=db.prepare(`INSERT INTO mydata_docs(mark,direction,issuer_afm,issue_date,inv_type,net_cents,vat_cents,gross_cents,cancelled) VALUES (?,'received',?,'2026-01-02','1.1',10000,?,?,?)`);
  doc.run('1','car',2400,12400,0);doc.run('2','equipment',2400,12400,0);doc.run('3','personal',1300,11300,0);doc.run('4','unknown',1200,11200,0);doc.run('5','equipment',2400,12400,1);
  let s=vatSnapshot('2026-01-01','2026-12-31');
  assert.equal(s.input,3600);assert.equal(s.excludedInput,3700);assert.equal(s.unreviewedInput,1200);assert.equal(s.unreviewedCount,1);
  const purchase=businessPurchaseHighlights('2026-01-01','2026-12-31');
  assert.equal(purchase.find(p=>p.category==='vehicle_lease')?.gross,12400);
  assert.equal(purchase.find(p=>p.category==='hardware')?.count,1);
  db.prepare("UPDATE mydata_vendors SET vat_treatment='review' WHERE afm='car'").run();
  assert.equal(vatSnapshot('2026-01-01','2026-12-31').input,3600);
  db.prepare("UPDATE mydata_vendors SET vat_treatment='deductible' WHERE afm='car'").run();
  assert.equal(vatSnapshot('2026-01-01','2026-12-31').input,6000);
  assert.equal(businessPurchaseHighlights('2026-01-01','2026-12-31').find(p=>p.category==='vehicle_lease')?.gross,12400);
  console.log('Business purchases: full recorded cost, independent VAT treatment, cancelled invoices, lease safety: ok');
 }finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
