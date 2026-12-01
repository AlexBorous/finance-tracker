import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-import-test-'));
 process.env.FINANCE_DB=path.join(dir,'test.db');
 const {getDb}=await import('../../lib/db');
 const {importCsv}=await import('../../lib/importer');
 const db=getDb();
 try{
  db.prepare("INSERT INTO accounts(id,name,institution,scope) VALUES ('eurobank-business','Business','eurobank','business')").run();
  const csv='\uFEFF"ΗΜ/ΝΙΑ ΚΙΝΗΣΗΣ";ΗΜ/ΝΙΑ ΑΞΙΑΣ;ΠΕΡΙΓΡΑΦΗ;ΠΟΣΟ;ΥΠΟΛΟΙΠΟ\r\n07/08/2026;10/08/2026;TEST SHOP;-47,21;10.172,14\r\n;;ΑΡΙΘΜΟΣ ΛΟΓΑΡΙΑΣΜΟΥ: TEST;;';
  const first=importCsv(csv,'eurobank-business','test.csv');
  assert.equal(first.inserted,1);assert.equal(first.skipped.length,1);
  assert.deepEqual(db.prepare('SELECT date,amount_cents FROM transactions').get(),{date:'2026-08-07',amount_cents:-4721});
  const again=importCsv(csv,'eurobank-business','renamed.csv');
  assert.equal(again.inserted,0);assert.equal(again.duplicates,1);
  console.log('Eurobank movement date, Greek amounts, footer skipping and repeat import: ok');
 }finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
