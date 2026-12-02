import { getDb } from './db';
import { CATEGORIES } from './categories';
import { monthsOfYear } from './stats';
import { withholdingFor,getTaxPlan } from './tax-metrics';
import { receiptPosition } from './tax-plan';
import { vatSnapshot } from './vat-ledger';
import { getPreference } from './preferences';
import { incomePosition,mixedIncomePosition } from './income-tax';
export interface ForecastInputs {age:number;children:number;soleBusiness:boolean;profit:number|null;minimum:number;withheld:number|null;previousAdvance:number;advanceRate:number;firstYear:boolean;incomePaid:number;vatPaid:number|null;openingCredit:number;confirmedInput:number|null;source:string;projectedGross:number|null;revenueVatRate:number;additionalCosts:number;salaryTaxable:number|null;salaryWithheld:number|null;salarySource:string;}
export const FORECAST_DEFAULTS:ForecastInputs={age:0,children:0,soleBusiness:true,profit:null,minimum:0,withheld:null,previousAdvance:0,advanceRate:55,firstYear:false,incomePaid:0,vatPaid:null,openingCredit:0,confirmedInput:null,source:'',projectedGross:null,revenueVatRate:24,additionalCosts:0,salaryTaxable:null,salaryWithheld:null,salarySource:''};
export function taxForecast(year:number){
 const from=`${year}-01-01`,to=`${year}-12-31`;const db=getDb();
 const inputs=getPreference<ForecastInputs>(`forecast:${year}`,FORECAST_DEFAULTS);
 const expenseIds=CATEGORIES.filter(c=>c.scope==='business'&&c.kind==='expense'&&c.id!=='efka').map(c=>c.id);
 const documents=db.prepare(`SELECT d.net_cents,d.vat_cents,d.inv_type,v.category,v.vat_treatment FROM mydata_docs d JOIN mydata_vendors v ON v.afm=d.issuer_afm WHERE d.direction='received' AND d.cancelled=0 AND d.issue_date BETWEEN ? AND ?`).all(from,to) as {net_cents:number;vat_cents:number;inv_type:string;category:string;vat_treatment:string}[];
 const purchases=documents.filter(d=>expenseIds.includes(d.category)).reduce((sum,d)=>sum+(d.inv_type.startsWith('5.')?-1:1)*(d.net_cents+(d.vat_treatment==='blocked'||['vehicle_lease','vehicle_running'].includes(d.category)?d.vat_cents:0)),0);
 const efka=(db.prepare(`SELECT COALESCE(-SUM(amount_cents),0) n FROM transactions WHERE date BETWEEN ? AND ? AND category='efka' AND scope='business' AND currency='EUR'`).get(from,to) as {n:number}).n;
 const revenue=monthsOfYear(String(year)).reduce((sum,m)=>sum+m.invoicedNet,0);
 const recordedProfit=Math.max(0,revenue-purchases-efka);
 const projectedNet=inputs.projectedGross===null?revenue:Math.round(inputs.projectedGross*100/(100+inputs.revenueVatRate));
 const projectedOutput=inputs.projectedGross===null?vatSnapshot(from,to).output:inputs.projectedGross-projectedNet;
 const projectedProfit=Math.max(0,projectedNet-purchases-efka-inputs.additionalCosts);
 const withheld=withholdingFor(from,to);
 const plan=getTaxPlan(year);const receiptCharge=plan?receiptPosition(plan).extraTax:0;
 const vat=vatSnapshot(from,to);
 const supported=year===2026&&inputs.age>=18&&(inputs.soleBusiness||(inputs.salaryTaxable!==null&&inputs.salaryWithheld!==null));
 const position=(withholding:number)=>{
  const a={profit:inputs.profit??projectedProfit,minimum:inputs.minimum,age:inputs.age,children:inputs.children,withheld:withholding,previousAdvance:inputs.previousAdvance,advanceRate:inputs.advanceRate,firstYear:inputs.firstYear,paid:inputs.incomePaid,receiptCharge:0};
  return inputs.soleBusiness?incomePosition(a):mixedIncomePosition(a,{taxable:inputs.salaryTaxable!,withheld:inputs.salaryWithheld!});
 };
 const income=supported?position(inputs.withheld??withheld):null;
 const vatRemaining=inputs.vatPaid===null?null:projectedOutput-(inputs.confirmedInput??vat.input)-inputs.openingCredit-inputs.vatPaid;
 const estimatedAnnualWithholding=revenue>0?Math.round(projectedNet*withheld/revenue):withheld;
 const incomeWithExpectedWithholding=supported?position(inputs.withheld??estimatedAnnualWithholding):null;
 const receiptIncomeBasis=Math.max(inputs.profit??projectedProfit,inputs.minimum)+(inputs.soleBusiness?0:inputs.salaryTaxable??0);
 const personalCategories=['groceries','dining','transport','utilities','health','shopping','entertainment'];
 const candidates=(db.prepare(`SELECT COALESCE(-SUM(amount_cents),0) n FROM transactions WHERE date BETWEEN ? AND ? AND scope='personal' AND currency='EUR' AND category IN (${personalCategories.map(()=>'?').join(',')})`).get(from,to,...personalCategories) as {n:number}).n;
 const personalCoverage=db.prepare(`SELECT (SELECT MIN(date) FROM transactions WHERE date BETWEEN ? AND ?) first,(SELECT MAX(date) FROM transactions WHERE date BETWEEN ? AND ?) last`).get(from,to,from,to) as {first:string|null;last:string|null};
 const businessCash=(db.prepare(`SELECT COALESCE(-SUM(amount_cents),0) n FROM transactions WHERE date BETWEEN ? AND ? AND scope='business' AND currency='EUR' AND category IN (${expenseIds.map(()=>'?').join(',')})`).get(from,to,...expenseIds) as {n:number}).n;
 const suggestedReceiptsTarget=Math.min(2000000,Math.round(receiptIncomeBasis*.3));
 return {year,inputs,revenue,purchases,efka,recordedProfit,projectedNet,projectedOutput,projectedProfit,estimatedAnnualWithholding,incomeWithExpectedWithholding,candidates,personalCoverage,businessCash,suggestedReceiptsTarget,withheld,receiptCharge,receiptsKnown:Boolean(plan),vat,income,vatRemaining,total:income&&vatRemaining!==null&&plan?income.additional+Math.max(0,vatRemaining)+receiptCharge:null};
}
export type TaxForecast=ReturnType<typeof taxForecast>;
