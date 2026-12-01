import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-mobile-api-'));
process.env.FINANCE_DB=path.join(dir,'test.db');
const {getDb}=await import('../../lib/db');
const {createMobileDevice}=await import('../../lib/mobile');
const {GET}=await import('../../app/api/mobile/transactions/route');
interface Page {transactions:{id:number;scope:string}[];nextCursor:string|null}
const db=getDb();
try {
  const device=createMobileDevice('Test phone');
  db.prepare("INSERT INTO accounts(id,name,institution,scope) VALUES ('test','Test account','other','personal')").run();
  const insert=db.prepare("INSERT INTO transactions(account_id,date,description,amount_cents,source,source_hash,scope,currency) VALUES ('test',?,?,?,?,?,?,?)");
  for(let id=1;id<=125;id++) insert.run('2026-01-01',id===125?'ΜΕΤΑΦΟΡΆ 100%':'Payment '+id,-id,'test','tx-'+id,id%2?'personal':'business','EUR');
  insert.run('2999-01-01','Future transaction',1,'test','future','personal','EUR');
  insert.run('2026-01-01','US dollars',1,'test','usd','personal','USD');
  const read=async(query='')=>GET(new Request(`https://finance.example/api/mobile/transactions${query}`,{headers:{Authorization:`Bearer ${device.token}`}}));
  let cursor:string|null=null;const ids:number[]=[];const sizes:number[]=[];
  do {
    const response=await read(cursor?'?cursor='+encodeURIComponent(cursor):'');assert.equal(response.status,200);
    const page=await response.json() as Page;ids.push(...page.transactions.map((t:{id:number})=>t.id));sizes.push(page.transactions.length);cursor=page.nextCursor;
  }while(cursor);
  assert.deepEqual(sizes,[50,50,25]);assert.equal(new Set(ids).size,125);assert.deepEqual(ids,[...ids].sort((a,b)=>b-a));
  const search=await (await read('?q='+encodeURIComponent('μεταφορα 100%'))).json() as Page;
  assert.equal(search.transactions.length,1,'Greek search must ignore case and accents, with literal wildcard characters.');
  const business=await (await read('?scope=business')).json() as Page;assert.ok(business.transactions.every((t:{scope:string})=>t.scope==='business'));
  assert.equal((await read('?cursor=bad')).status,400);assert.equal((await read('?scope=invalid')).status,400);
  assert.equal(GET(new Request('https://finance.example/api/mobile/transactions')).status,401);
  db.prepare("UPDATE mobile_devices SET revoked_at=datetime('now') WHERE id=?").run(device.id);assert.equal((await read()).status,401);
  console.log('Mobile API: cursor pagination, Greek search, literal filters, future/currency exclusion and authentication: ok');
} finally {db.close();fs.rmSync(dir,{recursive:true,force:true});}
