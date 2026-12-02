/** Production SSR smoke test. Run after pnpm build; uses a temporary database and no bank/API access. */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

async function main() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"finance-ux-test-"));
  process.env.FINANCE_DB=path.join(dir,"test.db");
  const { getDb }=await import("../../lib/db");
  const db=getDb();
  db.exec(`INSERT INTO accounts(id,name,institution,scope) VALUES ('test','Test bank','other','personal');
    INSERT INTO clients(id,name,afm,line_description,monthly_net_cents) VALUES ('test','Test client','001234567','Services',100000);
    INSERT INTO audit_items(topic,question,answer,status) VALUES ('vat','Test question','Test saved answer','answered');
    INSERT INTO mydata_docs(mark,direction,issuer_afm,issuer_name,issue_date,inv_type,net_cents,vat_cents,gross_cents)
    VALUES ('400009876543','received','009876543','Test vendor','2026-01-02','1.1',10000,2400,12400);`);
  const invoice=db.prepare(`INSERT INTO invoices(client_id,period,issue_date,due_date,line_description,number,net_cents,vat_cents,withholding_cents,total_cents,payable_cents,status)
    VALUES ('test',?,'2026-01-01','2026-01-15','Services',?,100000,24000,20000,124000,104000,?)`);
  invoice.run('2026-01','INV-1','issued'); invoice.run('2026-02','INV-2','draft'); invoice.run('2026-03','INV-3','paid');
  const tx=db.prepare(`INSERT INTO transactions(account_id,date,description,amount_cents,source,source_hash) VALUES ('test','2026-01-02',?,-2500,'test',?)`);
  tx.run('Old selected payment','selected');
  for(let i=0;i<310;i++) tx.run('Newer payment',String(i));
  let output='';
  const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3468'],{
    env:{...process.env,ENABLEBANKING_APP_ID:'',MYDATA_USER_ID:'',MYDATA_SUBSCRIPTION_KEY:''},stdio:'pipe',
  });
  server.stdout.on('data',(chunk)=>{output+=chunk.toString();});
  server.stderr.on('data',(chunk)=>{output+=chunk.toString();});
  const base='http://127.0.0.1:3468';
  const html=async(url:string,status:number|number[]=200)=>{
    const result=await fetch(base+url); assert.ok((Array.isArray(status)?status:[status]).includes(result.status),`${url}: status ${result.status}; ${output}`);
    // A render error still answers 200 with the error page, so check the body too.
    const body=await result.text(); assert.ok(!body.includes('This page could not load'),`${url}: render error; ${output}`); return body;
  };
  try {
    for(let i=0;i<60;i++){
      try {await fetch(base);break;}catch{if(i===59) throw new Error(output);await new Promise((resolve)=>setTimeout(resolve,100));}
    }
    for(const url of ['/','/transactions','/transactions?review=1','/invoices','/invoices/1','/budget','/aade','/import','/connect','/audit','/search']){
      const body=await html(url);
      assert.ok(body.includes('id="global-search"'),`Global search missing on ${url}`);
      assert.ok(body.includes('id="main-content"'),`Skip destination missing on ${url}`);
      assert.ok(body.includes('aria-current="page"') || url==='/search',`Active navigation missing on ${url}`);
    }
    const focused=await html('/transactions?m=2026-01&focus=1');
    assert.ok(focused.includes('id="transaction-1"'));
    assert.ok(focused.includes('Old selected payment'));
    const paid=await html('/invoices?status=paid');
    assert.ok(paid.includes('INV-3')); assert.ok(!paid.includes('INV-1')); assert.ok(!paid.includes('INV-2'));
    const searched=await html('/search?q=Old%20selected');
    assert.ok(searched.includes('focus=1')); assert.ok(searched.includes('#transaction-1'));
    const question=await html('/audit?focus=1');
    assert.match(question,/<details[^>]*id="question-1"[^>]*open=""/);
    const cached=await html('/aade?m=2026-01');
    assert.ok(cached.includes('id="document-400009876543"'));
    assert.ok(cached.includes('Showing saved myDATA records'));
    // Next's loading boundary can begin streaming before notFound() is reached.
    const missing=await html('/invoices/99999',[200,404]);
    assert.ok(missing.includes('This record could not be found'));
    assert.ok(missing.includes('name="robots" content="noindex"'));
    console.log('UX routes: all pages, active navigation, search destinations, invoice filters, saved AADE records, 404: ok');
  }finally{
    const stopped=new Promise((resolve)=>server.once('exit',resolve));
    server.kill('SIGTERM');await stopped;db.close();fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch((error)=>{console.error(error);process.exitCode=1;});
