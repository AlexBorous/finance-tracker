import { authenticateMobile } from '@/lib/mobile';
import { getDb } from '@/lib/db';
import { athensDate } from '@/lib/tax-plan';
import {foldText,matchesText,placeholders} from '@/lib/search-text';
export const dynamic='force-dynamic';
interface Row {id:number;date:string;description:string;amount_cents:number;currency:string;scope:string;category:string|null;account_name:string}
export function GET(request: Request) {
  if (!authenticateMobile(request.headers.get('authorization'))) return Response.json({error:'Sign in again.'},{status:401});
  const params=new URL(request.url).searchParams;
  const search=(params.get('q')??'').trim(),scope=params.get('scope')??'';
  const limit=50,cursor=params.get('cursor');
  if (search.length>120 || !['','personal','business','transfer','unknown'].includes(scope)) return Response.json({error:'Invalid filters.'},{status:400});
  let after:{date:string;id:number}|null=null;
  if (cursor) {
    if (cursor.length>150) return Response.json({error:'Invalid cursor.'},{status:400});
    try {
      const value=JSON.parse(Buffer.from(cursor,'base64url').toString('utf8'));
      if (cursor.length>150 || !/^\d{4}-\d{2}-\d{2}$/.test(value.date) || !Number.isSafeInteger(value.id) || value.id<1) throw new Error();
      after=value;
    } catch { return Response.json({error:'Invalid cursor.'},{status:400}); }
  }
  const clauses=["t.date<=?", "t.currency='EUR'"],values: (string|number)[]=[athensDate()];
  if (scope) {clauses.push('t.scope=?');values.push(scope);}
  if (after) {clauses.push('(t.date<? OR (t.date=? AND t.id<?))');values.push(after.date,after.date,after.id);}
  const db=getDb();
  if (search) {
    // Match descriptions in JavaScript (Greek accents and case), then load only one page of rows.
    const q=foldText(search),ids:number[]=[];
    for (const row of db.prepare(`SELECT t.id,t.description FROM transactions t WHERE ${clauses.join(' AND ')} ORDER BY t.date DESC,t.id DESC`).all(...values) as {id:number;description:string}[])
      if (matchesText(q,row.description) && ids.push(row.id)>limit) break;
    clauses.splice(0,clauses.length,`t.id IN (${placeholders(ids.length)})`);values.splice(0,values.length,...ids);
  }
  const rows=db.prepare(`SELECT t.id,t.date,t.description,t.amount_cents,t.currency,t.scope,t.category,t.note,t.revision,t.needs_review,(SELECT COUNT(*) FROM receipts r WHERE r.transaction_id=t.id) AS receipt_count,a.name AS account_name FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE ${clauses.join(' AND ')} ORDER BY t.date DESC,t.id DESC LIMIT ?`).all(...values,limit+1) as Row[];
  const transactions=rows.slice(0,limit),last=transactions.at(-1);
  const nextCursor=rows.length>limit && last ? Buffer.from(JSON.stringify({date:last.date,id:last.id})).toString('base64url') : null;
  return Response.json({version:1,transactions,nextCursor},{headers:{'Cache-Control':'private, no-store'}});
}
