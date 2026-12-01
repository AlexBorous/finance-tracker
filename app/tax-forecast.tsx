import {taxForecast} from '@/lib/forecast';
import {formatCents} from '@/lib/money';
import {saveForecast} from './actions';
import {SubmitButton} from './feedback';
import {getAadeAccountSnapshot} from '@/lib/aade-account';
import {AnnualTaxWorkspace} from './annual-tax-workspace';

export function TaxForecastPanel({year}:{year:number}){
 const f=taxForecast(year),p=f.inputs;
 const account=getAadeAccountSnapshot();
 const amount=(c:number|null)=>c===null?'':(c/100).toFixed(2);
 return <section className="tax-forecast" id="tax-forecast">
  {account&&<div className="annual-account"><div><span>Latest myAADE debt check</span><strong>{formatCents(account.unregulated+account.regulated)}</strong></div><details className="quiet-help"><summary>Checked {new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'Europe/Athens'}).format(new Date(account.checkedAt))}</summary><p>Saved observation, not a live connection. Individual debts outside and inside repayment arrangements; excludes co-liability. This is separate from future tax on {year} income.</p></details></div>}
  <div className="forecast-heading"><h2>Your {year} tax plan</h2><span>Future tax, not a bill</span></div>
  {p.salarySource&&<p className="annual-assumption"><b>Salary assumption:</b> {p.salarySource}</p>}
  <AnnualTaxWorkspace forecast={f}/>
  <details className="task-details" open={!f.income||f.vatRemaining===null}><summary>Edit income, salary & tax assumptions</summary>
   <form action={saveForecast} className="form-stack" style={{marginTop:18}}>
    <input type="hidden" name="year" value={year}/>
    <div className="tax-fields">
     <label>Projected full-year invoices, including VAT (€)<input name="projectedGross" inputMode="decimal" defaultValue={amount(p.projectedGross)} placeholder="Use recorded income if blank"/></label>
     <label>VAT rate on projected invoices<select name="revenueVatRate" defaultValue={p.revenueVatRate}>{[0,6,13,24].map(rate=><option key={rate} value={rate}>{rate}%</option>)}</select></label>
     <label>Additional business costs expected this year (€)<input name="additionalCosts" inputMode="decimal" defaultValue={amount(p.additionalCosts)} required/></label>
     <label>Age at year-end<input name="age" type="number" min="18" max="110" defaultValue={p.age||''} required/></label>
     <label>Dependent children<input name="children" type="number" min="0" max="20" defaultValue={p.children} required/></label>
     <label>Override full-year taxable business profit (€)<input name="profit" inputMode="decimal" defaultValue={amount(p.profit)} placeholder={amount(f.projectedProfit)} /></label>
     <label>Applicable minimum business income (€)<input name="minimum" inputMode="decimal" defaultValue={amount(p.minimum)} required/></label>
     <label>VAT already paid for {year} periods (€)<input name="vatPaid" inputMode="decimal" defaultValue={amount(p.vatPaid)} placeholder="Enter confirmed payments"/></label>
     <label>Opening VAT credit (€)<input name="openingCredit" inputMode="decimal" defaultValue={amount(p.openingCredit)} required/></label>
    </div>
    <label className="tax-checkbox"><input type="checkbox" name="soleBusiness" value="1" defaultChecked={p.soleBusiness}/> Business income only, no salary, rent or pension income</label>
    <details className="quiet-help" open={!p.soleBusiness}><summary>Salary earned earlier this year</summary><p className="foot">This model supports business income plus salary. Other income types need separate review. Enter taxable pay, not net bank deposits.</p><div className="tax-fields"><label>Full-year taxable salary (€)<input name="salaryTaxable" inputMode="decimal" defaultValue={amount(p.salaryTaxable)} placeholder="Taxable salary, including bonuses"/></label><label>Salary tax withheld (€)<input name="salaryWithheld" inputMode="decimal" defaultValue={amount(p.salaryWithheld)} placeholder="From payslips or certificate"/></label></div><label>Salary source / assumptions<input name="salarySource" maxLength={500} defaultValue={p.salarySource}/></label></details>
    <details className="quiet-help"><summary>Withholding, advance tax & other adjustments</summary><div className="tax-fields">
     <label>Full-year withholding (€)<input name="withheld" inputMode="decimal" defaultValue={amount(p.withheld)} placeholder={amount(f.withheld)}/></label>
     <label>Previous advance credit for this income year (€)<input name="previousAdvance" inputMode="decimal" defaultValue={amount(p.previousAdvance)} required/></label>
     <label>Advance tax rate (%)<input name="advanceRate" type="number" min="0" max="100" step="0.1" defaultValue={p.advanceRate} required/></label>
     <label>Income tax already paid for this same income year (€)<input name="incomePaid" inputMode="decimal" defaultValue={amount(p.incomePaid)} required/></label>
     <label>Confirmed deductible input VAT (€)<input name="confirmedInput" inputMode="decimal" defaultValue={amount(p.confirmedInput)} placeholder={amount(f.vat.input)}/></label>
    </div><label className="tax-checkbox"><input type="checkbox" name="firstYear" value="1" defaultChecked={p.firstYear}/> First year declaring business income: reduce the advance by half</label></details>
    <label>Source / accountant note<input name="source" defaultValue={p.source} maxLength={500} placeholder="e.g. VAT returns and payments checked"/></label>
    <div><SubmitButton className="primary">Save my estimate</SubmitButton></div>
   </form>
  </details>
  <details className="quiet-help"><summary>Show the calculation</summary>
   <p>Recorded fees: {formatCents(f.revenue)}. Categorised business purchase costs: {formatCents(f.purchases)}. Recorded paid ΕΦΚΑ: {formatCents(f.efka)}. Record-based profit scenario: {formatCents(f.recordedProfit)}.</p>
   {f.income&&<p>Tax basis {formatCents(f.income.basis)}; income tax {formatCents(f.income.tax)}; new advance {formatCents(f.income.advance)}; withholding {formatCents(p.withheld??f.withheld)}; previous advance credit {formatCents(p.previousAdvance)}.{f.income.possibleCredit>0?` Possible income-tax credit: ${formatCents(f.income.possibleCredit)}. This is not automatically offset against VAT.`:''}</p>}
   {!p.soleBusiness&&<p>Taxable salary {formatCents(p.salaryTaxable??0)} is added before applying the progressive scale. Salary withholding {formatCents(p.salaryWithheld??0)} is credited separately. The employee tax reduction applies only to salary tax.</p>}
   <p>The blank profit field uses projected invoices excluding VAT, less recorded vendor costs, paid ΕΦΚΑ and your additional expected costs. Equipment is included at recorded cost; adjust for depreciation, private use and deposits. No further future costs are assumed unless entered. Minimum income, personal living/acquisition presumptions and special deductions require review. Household loan payments are not business expenses.</p>
   {p.source&&<p>Saved evidence: {p.source}</p>}
   <p><a href="https://minfin.gov.gr/forologiki-politiki/forologikos-odigos/forologia-eisodimatos/" target="_blank" rel="noreferrer">2026 income tax rules</a> · <a href="https://www.aade.gr/exypiretisi-enimerosi/hristikoi-odigoi/enarxi-epiheirimatikis-drastiriotitas/prokataboli-foroy-eisodimatos-apo-epiheirimatiki" target="_blank" rel="noreferrer">Advance tax</a></p>
  </details>
 </section>;
}
