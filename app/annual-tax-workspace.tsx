"use client";
import {useId,useState} from 'react';
import type {TaxForecast} from '@/lib/forecast';
import {incomePosition,mixedIncomePosition} from '@/lib/income-tax';
import {formatCents} from '@/lib/money';
import {euroInput} from '@/lib/vat';

/** What-if controls never write transactions or change saved forecast inputs. */
export function AnnualTaxWorkspace({forecast:f}:{forecast:TaxForecast}){
 const id=useId(),p=f.inputs;
 const [scenario,setScenario]=useState<'recorded'|'expected'>('recorded');
 const [cost,setCost]=useState('0');
 const [pointer,setPointer]=useState(false);
 const expense=euroInput(cost);
 const valid=expense!==null&&expense>=0;
 if(!f.income)return <p className="notice">{f.year!==2026?'The income-tax model currently covers 2026.':'Complete your income and salary figures below to calculate a provisional reserve.'}</p>;
 const withholding=p.withheld??(scenario==='expected'?f.estimatedAnnualWithholding:f.withheld);
 const assumptions={profit:Math.max(0,(p.profit??f.projectedProfit)-(valid?expense:0)),minimum:p.minimum,age:p.age,children:p.children,withheld:withholding,previousAdvance:p.previousAdvance,advanceRate:p.advanceRate,firstYear:p.firstYear,paid:p.incomePaid,receiptCharge:0};
 const calculate=(profit:number)=>p.soleBusiness?incomePosition({...assumptions,profit}):mixedIncomePosition({...assumptions,profit},{taxable:p.salaryTaxable!,withheld:p.salaryWithheld!});
 const income=calculate(assumptions.profit),baseline=calculate(p.profit??f.projectedProfit);
 const reserve=f.vatRemaining===null?null:income.additional+Math.max(0,f.vatRemaining)+f.receiptCharge;
 const savings=baseline.balance-income.balance;
 const taxableBasis=Math.max(assumptions.profit,p.minimum)+(p.soleBusiness?0:p.salaryTaxable??0);
 const distance=Math.max(0,taxableBasis-4000000);
 const target=Math.min(2000000,Math.round(taxableBasis*.3));
 return <div className="annual-workspace" data-pointer={pointer} onPointerDown={()=>setPointer(true)} onKeyDown={()=>setPointer(false)}>
  <fieldset className="workbench-tabs annual-scenarios"><legend>Business withholding</legend>
   <label className={scenario==='recorded'?'selected':''}><input type="radio" name={`${id}-scenario`} checked={scenario==='recorded'} onChange={()=>setScenario('recorded')}/>Recorded so far</label>
   <label className={scenario==='expected'?'selected':''}><input type="radio" name={`${id}-scenario`} checked={scenario==='expected'} onChange={()=>setScenario('expected')}/>Same rate continues</label>
  </fieldset>
  <p className="foot">{p.withheld!==null?`Using your full-year withholding override: ${formatCents(withholding)} in both scenarios.`:scenario==='recorded'?`${formatCents(withholding)} business tax withheld. No further withholding assumed.`:`${formatCents(withholding)} projected withholding at the recorded average rate. Future withholding is not guaranteed.`}</p>
  <div className="annual-reserve" aria-live="polite" aria-atomic="true">
   <div><span>{valid&&expense>0?'Reserve after simulated expense':'Provisional amount to reserve'}</span><strong>{valid?(reserve===null?'VAT payments needed':formatCents(reserve)):'Check the expense amount'}</strong></div>
   <span className="pill warn">Planning estimate</span>
  </div>
  <dl className="annual-ledger">
   <div><dt>Income tax + advance, after withholding</dt><dd>{formatCents(income.additional)}</dd></div>
   <div><dt>VAT still to reserve for the year</dt><dd>{f.vatRemaining===null?'Not reconciled':formatCents(Math.max(0,f.vatRemaining))}</dd></div>
   <div><dt>Personal-receipts shortfall charge</dt><dd>{f.receiptsKnown?formatCents(f.receiptCharge):'Not confirmed; excluded'}</dd></div>
   {income.possibleCredit>0&&<div className="annual-credit"><dt>Possible income-tax refund</dt><dd>{formatCents(income.possibleCredit)}</dd></div>}
  </dl>
  {income.possibleCredit>0&&<p className="foot">A possible refund is separate from your VAT reserve. No automatic offset is assumed.</p>}
  <div className="annual-expense" aria-labelledby={`${id}-expense-title`}>
   <div className="workbench-section-head"><h3 id={`${id}-expense-title`}>Try an additional business expense</h3><button type="button" className="ghost" onClick={()=>setCost('0')}>Reset</button></div>
   <label htmlFor={`${id}-cost`}>Amount deductible in {f.year} (€)</label>
   <div className="annual-cost-controls"><input id={`${id}-cost`} type="text" inputMode="decimal" value={cost} onChange={e=>setCost(e.target.value)} aria-invalid={!valid} aria-describedby={`${id}-cost-help`}/>
    <div className="purchase-presets">{[500,1000,2500].map(v=><button key={v} type="button" onClick={()=>setCost(String(v))}>{formatCents(v*100)}</button>)}</div>
   </div>
   <p className="foot" id={`${id}-cost-help`}>Simulation only. Exclude recoverable VAT. For equipment, enter this year’s depreciation; for a lease, enter this year’s qualifying rental cost. Deposits are not automatically expenses. VAT savings are not simulated here.</p>
   {!valid?<p role="alert" className="notice bad">Enter a non-negative amount with up to two decimals.</p>:<>
    <div className="annual-impact" aria-live="polite"><span>Income-tax saving <b>{formatCents(savings)}</b></span><span>Cost after income-tax benefit <b>{formatCents(Math.max(0,expense!-savings))}</b></span></div>
    <div className="annual-bracket"><div><span>Combined taxable income</span><b>{formatCents(taxableBasis)}</b></div><div className="annual-bracket-track" role="img" aria-label={`${formatCents(distance)} above the €40,000 bracket boundary`}><span style={{transform:`scaleX(${Math.min(1,taxableBasis/6000000)})`}}/></div><p className="foot">{distance>0?<>{formatCents(distance)} of further deductions to reach €40,000. Only the income above a boundary takes the higher rate.</>:<>At or below €40,000 in this scenario. Buying more still uses cash.</>}</p></div>
   </>}
  </div>
  <div className="annual-receipts"><h3>Personal spending is a separate target</h3><dl className="annual-ledger"><div><dt>Estimated standard receipts target</dt><dd>{formatCents(target)}</dd></div><div><dt>Categorised personal bank spending</dt><dd>{formatCents(f.candidates)}</dd></div></dl><p className="foot">Bank categories are candidates, not confirmed eligible receipts. Business deductions do not automatically count as personal receipts. <a href="#year-end">Check eligible receipts</a></p></div>
 </div>;
}
