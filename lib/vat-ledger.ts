import { getDb } from "./db";
import { CATEGORIES } from "./categories";
import { vatFor } from "./stats";

export function vatSnapshot(from: string, to: string) {
  const db=getDb();
  const position=vatFor(from,to);
  const personal=CATEGORIES.filter((c)=>c.scope!=="business").map((c)=>c.id);
  const docs=db.prepare(`SELECT d.vat_cents,d.inv_type,v.category,v.vat_treatment FROM mydata_docs d
    LEFT JOIN mydata_vendors v ON v.afm=d.issuer_afm
    WHERE d.direction='received' AND d.cancelled=0 AND d.issue_date BETWEEN ? AND ?`).all(from,to) as {vat_cents:number;inv_type:string;category:string|null;vat_treatment:string|null}[];
  let unreviewedInput=0, excludedInput=0, unreviewedCount=0;
  for(const doc of docs){
    const signed=doc.inv_type.startsWith('5.')?-doc.vat_cents:doc.vat_cents;
    if((doc.category && personal.includes(doc.category)) || doc.vat_treatment==='blocked' || (['vehicle_lease','vehicle_running'].includes(doc.category??'') && doc.vat_treatment!=='deductible')) excludedInput+=signed;
    else if(!doc.category || doc.category==='other_business' || doc.vat_treatment!=='deductible'){unreviewedInput+=signed;unreviewedCount++;}
  }
  const sync=db.prepare('SELECT last_at,last_error FROM mydata_sync WHERE id=1').get() as {last_at:string|null;last_error:string|null}|undefined;
  const taxPayments=db.prepare(`SELECT COUNT(*) count,COALESCE(-SUM(amount_cents),0) cents FROM transactions
    WHERE date BETWEEN ? AND ? AND category='tax_payment' AND currency='EUR' AND scope='business'`).get(from,to) as {count:number;cents:number};
  return {from,to,output:position.out,input:position.input,position:position.due,unreviewedInput,unreviewedCount,
    excludedInput,documentCount:docs.length,lastSync:sync?.last_at??null,syncFailed:Boolean(sync?.last_error),
    mixedTaxPayments:taxPayments.cents,mixedTaxPaymentCount:taxPayments.count};
}
export type VatSnapshot=ReturnType<typeof vatSnapshot>;
