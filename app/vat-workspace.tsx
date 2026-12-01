"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { formatCents } from "@/lib/money";
import { euroInput, vatScenario } from "@/lib/vat";
import type { VatSnapshot } from "@/lib/vat-ledger";

type View="explain"|"reconcile"|"purchase";
export function VatWorkspace({snapshot,label}:{snapshot:VatSnapshot;label:string}) {
  const id=useId();
  const [view,setView]=useState<View>('explain');
  const [pointerMotion,setPointerMotion]=useState(false);
  const [input,setInput]=useState((snapshot.input/100).toFixed(2));
  const [credit,setCredit]=useState('0');
  const [payments,setPayments]=useState('0');
  const [gross,setGross]=useState('0');
  const [rate,setRate]=useState(24);
  const [share,setShare]=useState(0);
  const values=[euroInput(input),euroInput(credit),euroInput(payments),euroInput(gross)];
  const valid=values.every((v)=>v!==null)&&values.slice(1).every((v)=>v!==null&&v>=0);
  const result=valid?vatScenario({output:snapshot.output,input:values[0]!,openingCredit:values[1]!,payments:values[2]!,purchaseGross:values[3]!,purchaseVatRate:rate,eligiblePercent:share}):null;
  const max=Math.max(1,Math.abs(snapshot.output),Math.abs(snapshot.input),Math.abs(snapshot.position));
  const reset=()=>{setInput((snapshot.input/100).toFixed(2));setCredit('0');setPayments('0');setGross('0');setRate(24);setShare(0);};
  const tabs:[View,string][]=[['explain','Breakdown'],['reconcile','Payments & credits'],['purchase','Purchase calculator']];
  return <section id="vat-workspace" className="vat-workspace" data-motion={pointerMotion?'pointer':'keyboard'} onPointerDown={()=>setPointerMotion(true)} onKeyDown={()=>setPointerMotion(false)} aria-labelledby={`${id}-title`}>
    <header className="vat-heading"><h2 id={`${id}-title`}>VAT <span>{label}</span></h2><span className="vat-status">Estimate · not a bill</span></header>
    <div className="vat-stage">
      <div className="vat-position"><span>Recorded VAT difference</span><strong>{formatCents(snapshot.position)}</strong><p>Amount still owed: <b>not confirmed</b></p></div>
      <div className="vat-equation" aria-label="Recorded VAT calculation">
        {[["VAT charged",snapshot.output,"output"],["Input VAT, provisional",snapshot.input,"input"],["Difference",snapshot.position,"difference"]].map(([name,amount,kind])=><div className="vat-equation-row" key={String(kind)}><div><span>{name}</span><b>{formatCents(Number(amount))}</b></div><div className="vat-track"><span className={`vat-fill ${kind}`} style={{transform:`scaleX(${Math.min(1,Math.abs(Number(amount))/max)})`}} /></div></div>)}
      </div>
    </div>
    <fieldset className="workbench-tabs"><legend className="sr-only">VAT tools</legend>{tabs.map(([value,title])=><label key={value} className={view===value?'selected':''}><input type="radio" name={`${id}-view`} value={value} checked={view===value} onChange={()=>setView(value)} />{title}</label>)}</fieldset>
    <div className="workbench-content">
      <div hidden={view!=='explain'}>
        <div className="vat-next-step"><span className="status-dot" aria-hidden="true" /><div><b>Check what you’ve already paid first.</b><p>This figure includes earlier periods. Payments and carried credits haven’t been deducted.</p></div><button type="button" onClick={()=>setView('reconcile')}>Add payments</button></div>
        {snapshot.unreviewedCount>0&&<p className="vat-review-note"><Link href="#mydata-records">{snapshot.unreviewedCount} vendor invoices need review</Link><span>{formatCents(snapshot.unreviewedInput)} of provisional input VAT</span></p>}
        <details className="quiet-help"><summary>Should I buy more to reduce this?</summary><p>Only buy what your business needs. A purchase costs more cash than the VAT it saves. Personal receipts are a separate target under the Personal receipts tab.</p></details>
      </div>
      <div hidden={view!=='reconcile'}>
        <div className="workbench-section-head"><h3>What’s already covered?</h3><button type="button" className="ghost" onClick={reset}>Reset</button></div>
        <div className="reconcile-fields">
          <label>Deductible input VAT (€)<input type="text" inputMode="decimal" value={input} onChange={(e)=>setInput(e.target.value)} /></label>
          <label>Credit entering this period (€)<input type="text" inputMode="decimal" value={credit} onChange={(e)=>setCredit(e.target.value)} /></label>
          <label>VAT paid for these periods (€)<input type="text" inputMode="decimal" value={payments} onChange={(e)=>setPayments(e.target.value)} /></label>
        </div>
        <div className="worksheet-result" aria-live="polite"><span>Worksheet remainder</span><strong>{result?formatCents(result.reconciledPosition):'—'}</strong><small>Simulation only. Confirm against filed returns.</small></div>
        <details className="quiet-help"><summary>Which amounts should I enter?</summary><p>Use confirmed figures for {snapshot.from} to {snapshot.to}. Input VAT starts with the provisional imported amount. Opening credit is the credit entering that period, not credits carried between months inside it. Payments must cover these same periods. Refunds, amendments and extra assessments need separate reconciliation. A negative remainder is not a confirmed refund.</p>{snapshot.mixedTaxPaymentCount>0&&<p>{formatCents(snapshot.mixedTaxPayments)} is categorised as tax payments in your bank ledger. It may include income tax or older debts, so it hasn’t been subtracted automatically.</p>}</details>
      </div>
      <div hidden={view!=='purchase'}>
        <div className="workbench-section-head"><h3>Would a planned purchase help?</h3><span className="tiny muted">VAT only</span></div>
        <p className="tiny muted">Only for eligible purchases in the correct tax period. New spending does not clear old VAT debt.</p>
        <div className="purchase-layout"><div>
          <label className="scenario-field">Total price, including VAT (€)<input type="text" inputMode="decimal" value={gross} onChange={(e)=>setGross(e.target.value)} /></label>
          <div className="purchase-presets" aria-label="Example prices">{[250,500,1000,2500].map((value)=><button type="button" key={value} onClick={()=>setGross(String(value))}>{formatCents(value*100)}</button>)}</div>
          <label className="scenario-field">Invoice VAT rate<select value={rate} onChange={(e)=>setRate(Number(e.target.value))}><option value={24}>24%</option><option value={13}>13%</option><option value={6}>6%</option><option value={0}>0% / no VAT shown</option></select></label>
          <label className="scenario-field">Eligible VAT share <b>{share}%</b><input type="range" min="0" max="100" step="5" value={share} onChange={(e)=>setShare(Number(e.target.value))} /></label>
        </div><div className="purchase-impact" aria-live="polite">
          <dl><div><dt>VAT in the price</dt><dd>{result?formatCents(result.purchaseVat):'—'}</dd></div><div><dt>Potential VAT deduction</dt><dd>{result?formatCents(result.deductiblePurchaseVat):'—'}</dd></div></dl>
          <div className="purchase-chart" role="img" aria-label={result?`Purchase ${formatCents(values[3]!)}; positive VAT remainder reduced by ${formatCents(result.immediateReduction)}; cash still spent ${formatCents(result.cashAfterVatReduction)}.`:'Enter valid amounts.'}><div className="purchase-chart-track"><span className="purchase-chart-credit" style={{transform:`scaleX(${result&&values[3]!>0?result.immediateReduction/values[3]!:0})`}} /></div><div className="purchase-chart-key"><span>VAT reduction</span><span>Cash still spent</span></div></div>
          <span className="impact-label">Cash still spent</span><strong className="impact-amount">{result?formatCents(result.cashAfterVatReduction):'—'}</strong><small>After possible reduction of a positive VAT remainder.</small>
        </div></div>
        <details className="quiet-help"><summary>Calculator assumptions</summary><p>Eligible share starts at 0% until you confirm deductibility. This uses the Payments & credits inputs above. A new purchase does not settle old overdue VAT. It may create a future credit rather than cash back. No income-tax saving is assumed. Foreign reverse-charge invoices need separate treatment. No records are changed.</p></details>
      </div>
      {!valid&&<p className="notice bad" role="alert">Use amounts with up to two decimals. Credit, payments and price must be zero or positive.</p>}
    </div>
    <footer className="vat-footer"><span>{snapshot.lastSync?`Updated ${snapshot.lastSync.slice(0,10)}`:'No myDATA sync yet'}{snapshot.syncFailed?' · sync needs attention':''}</span><details><summary>Source & limitations</summary><p>{snapshot.from} to {snapshot.to}. Imported invoices, not an AADE debt statement. Payments, prior credits and return adjustments need reconciliation. <a href="https://aade.gr/exypiretisi-enimerosi/hristikoi-odigoi/enarxi-epiheirimatikis-drastiriotitas/ypoboli-diloseon-fpa" target="_blank" rel="noreferrer">AADE VAT guidance</a></p></details></footer>
  </section>;
}
