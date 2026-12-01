import {recurringIssues} from './planning';
import {getDb} from './db';
import {getBudgets} from './budget';
import {getPreference} from './preferences';
import {athensDate,receiptPosition} from './tax-plan';
import {getTaxPlan} from './tax-metrics';
import {formatCents} from './money';
export interface AlertPreferences {budget:boolean;large:boolean;invoices:boolean;receipts:boolean;banks:boolean;largeCents:number;quietStart:number;quietEnd:number;}
export const DEFAULT_ALERT_PREFS:AlertPreferences={budget:true,large:true,invoices:true,receipts:true,banks:true,largeCents:20000,quietStart:22,quietEnd:8};
export interface FinanceAlert {key:string;kind:string;title:string;detail:string;href:string;severity:'warning'|'info';}
export function alertPreferences(){return getPreference('alert-preferences',DEFAULT_ALERT_PREFS);}
export function inQuietHours(hour:number,start:number,end:number){return start===end?false:start<end?hour>=start&&hour<end:hour>=start||hour<end;}
export function getAlerts(today=athensDate(),includeDismissed=false):FinanceAlert[]{
 const db=getDb(),prefs=alertPreferences(),month=today.slice(0,7),year=Number(today.slice(0,4));const out:FinanceAlert[]=[];
 if(prefs.budget)for(const budget of getBudgets()){
  const [y,m]=month.split('-').map(Number);const first=new Date(Date.UTC(y,m-budget.every_months,1)).toISOString().slice(0,10);
  const spent=Math.max(0,(db.prepare(`SELECT COALESCE(-SUM(amount_cents),0) n FROM transactions WHERE date BETWEEN ? AND ? AND scope='personal' AND currency='EUR' AND category=?`).get(first,today,budget.category) as {n:number}).n);
  const cap=budget.monthly_cents*budget.every_months;if(cap<=0||spent<cap*.8)continue;const over=spent>=cap;
  out.push({key:`budget:${month}:${budget.category}:${over?'100':'80'}`,kind:'budget',title:`${budget.category.replaceAll('_',' ')}: ${over?'limit reached':'80% of limit reached'}`,detail:`${formatCents(spent)} of ${formatCents(cap)} in the ${budget.every_months}-month window.`,href:`/transactions?category=${budget.category}&scope=personal`,severity:over?'warning':'info'});
 }
 if(prefs.large){
  const first=new Date(`${today}T12:00:00Z`);first.setUTCDate(first.getUTCDate()-6);
  const rows=db.prepare(`SELECT id,date,description,amount_cents FROM transactions WHERE date BETWEEN ? AND ? AND amount_cents<=? AND currency='EUR' AND scope IN ('personal','business','unknown') AND COALESCE(category,'') NOT IN ('tax_payment','efka') ORDER BY date DESC,id DESC LIMIT 20`).all(first.toISOString().slice(0,10),today,-prefs.largeCents) as {id:number;date:string;description:string;amount_cents:number}[];
  for(const t of rows)out.push({key:`large:${t.id}`,kind:'large',title:`Large payment: ${formatCents(-t.amount_cents)}`,detail:`${t.date} · ${t.description}`,href:`/transactions?focus=${t.id}#transaction-${t.id}`,severity:'info'});
 }
 if(prefs.invoices){
  const rows=db.prepare(`SELECT i.id,i.due_date,i.payable_cents,c.name FROM invoices i JOIN clients c ON c.id=i.client_id WHERE i.status='issued' AND i.due_date<? ORDER BY i.due_date`).all(today) as {id:number;due_date:string;payable_cents:number;name:string}[];
  for(const i of rows)out.push({key:`invoice:${i.id}:${i.due_date}`,kind:'invoices',title:`${i.name}: payment overdue`,detail:`${formatCents(i.payable_cents)} expected; due ${i.due_date}.`,href:`/invoices/${i.id}`,severity:'warning'});
 }
 if(prefs.receipts&&today>=`${year}-11-01`){const plan=getTaxPlan(year);if(plan){const p=receiptPosition(plan,today);if(p.gap>0)out.push({key:`receipts:${year}:${month}`,kind:'receipts',title:p.ageDays>14?'Update your receipts total':`${formatCents(p.gap)} left against your receipts target`,detail:p.ageDays>14?`The saved total is ${p.ageDays} days old. Check it before planning more spending.`:`Potential extra tax if the gap remains: ${formatCents(p.extraTax)}.`,href:`/aade?y=${year}#year-end`,severity:'warning'});}}
 if(prefs.banks){const rows=db.prepare(`SELECT id,bank,valid_until,status FROM bank_connections WHERE status IN ('expired','error') OR (status='active' AND valid_until<=datetime(?,'+14 days'))`).all(today) as {id:number;bank:string;valid_until:string|null;status:string}[];for(const c of rows)out.push({key:`bank:${c.id}:${c.valid_until??c.status}`,kind:'banks',title:`${c.bank}: bank access needs attention`,detail:c.valid_until?`Access expires ${c.valid_until.slice(0,10)}.`:'Reconnect to resume importing.',href:'/connect',severity:'warning'});}
 for(const issue of recurringIssues(today))out.push({...issue,kind:'recurring',href:'/planning',severity:'warning'});
 if(includeDismissed)return out;
 const dismissed=new Set((db.prepare('SELECT alert_key FROM alert_dismissals').all() as {alert_key:string}[]).map(r=>r.alert_key));return out.filter(a=>!dismissed.has(a.key));
}
