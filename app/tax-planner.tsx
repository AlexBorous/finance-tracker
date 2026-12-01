import Link from "next/link";
import { formatCents } from "@/lib/money";
import { getTaxPlan, taxHealth } from "@/lib/tax-metrics";
import { athensDate, receiptPosition, TAX_RULE_REVIEWED, TAX_RULE_SOURCE } from "@/lib/tax-plan";
import { addAuditItem, updateTaxPlan } from "./actions";
import { SubmitButton } from "./feedback";
import { ReceiptPreview } from "./receipt-preview";
import {taxForecast} from '@/lib/forecast';

export function TaxPlanner({ year, compact = false }: { year: number; compact?: boolean }) {
  const plan = getTaxPlan(year);
  const today = athensDate();
  const position = plan ? receiptPosition(plan, today) : null;
  const forecast=!compact&&!plan?taxForecast(year):null;
  const defaultDate = today < `${year}-01-01` ? "" : today > `${year}-12-31` ? `${year}-12-31` : today;
  if (compact) return <div className="receipt-summary" id="year-end"><div><span>Personal receipts · {year}</span><b>{position ? position.gap > 0 ? `${formatCents(position.gap)} left to cover` : "Saved target covered" : "Target not set yet"}</b></div><Link href={`/aade?y=${year}#year-end`}>{plan ? "View target" : "Set target"}</Link></div>;
  return (
    <section className="panel tax-planner" id="year-end" aria-labelledby="tax-planner-title">
      <div className="row panel-head">
        <h2 id="tax-planner-title">{year} · Personal electronic receipts</h2>
        <span className="spacer" />
        {compact && <Link href={`/aade?y=${year}#year-end`}>{plan ? "Update plan" : "Set up year-end plan"} →</Link>}
      </div>
      {position && plan ? <>
        <p className="tax-verdict">
          {position.gap > 0 ? <><b>{formatCents(position.gap)}</b> still needed against your saved annual target.</> : position.target === 0 ? "No receipts required under your saved income and rule." : <>Your saved receipts cover the target, with {formatCents(position.surplus)} to spare.</>}
        </p>
        <dl className="strip tax-strip">
          <div><dt>Annual target</dt><dd>{formatCents(position.target)}</dd><span>{Math.round(position.rate * 100)}% of {formatCents(plan.income_cents)} income, capped{plan.seized_account ? " at €5,000" : " at €20,000"}</span></div>
          <div><dt>Confirmed receipts</dt><dd>{formatCents(plan.receipts_cents)}</dd><span>1 Jan to {plan.receipts_as_of}</span></div>
          <div><dt>Potential extra tax</dt><dd className={position.gap ? "warnc" : "in"}>{formatCents(position.extraTax)}</dd><span>22% of the gap if left uncovered</span></div>
          <div><dt>{position.ended ? "Year closed" : "Needed per day"}</dt><dd>{position.perDay === null ? "—" : formatCents(position.perDay)}</dd><span>{position.ended ? "New payments cannot cover this year" : `${position.daysLeft} days including today, through 31 Dec`}</span></div>
        </dl>
        <label className="tiny" htmlFor="receipt-progress">{position.coverage.toFixed(1)}% of target covered</label>
        <progress id="receipt-progress" className="receipt-progress" value={position.coverage} max={100}>{position.coverage.toFixed(1)}%</progress>
        <p className="foot">Based on your saved income estimate and receipts total. {position.ageDays > 0 ? `Receipts are ${position.ageDays} day${position.ageDays === 1 ? "" : "s"} old; update before deciding what remains.` : "Receipts updated through today."} {plan.source_note}</p>
        {!position.rulesReviewed && <p className="notice">Rules for {year} have not been separately verified. These figures use the 2025–2026 planning rules; confirm them before relying on this plan.</p>}
      </> : <><p>Confirm which personal payments count before deciding to spend more.</p>{forecast&&<dl className="annual-ledger"><div><dt>Estimated target from your income plan</dt><dd>{forecast.income?formatCents(forecast.suggestedReceiptsTarget):'Income details needed'}</dd></div><div><dt>Categorised bank spending, eligibility unconfirmed</dt><dd>{formatCents(forecast.candidates)}</dd></div></dl>}<p className="foot">These bank categories do not confirm eligibility. No receipt shortfall charge is included in the year estimate until you save an eligible total.</p></>}
      {!compact && <>

        <details className="tax-inputs" open={!plan}>
          <summary>{plan ? "Edit income, receipts and applicable rule" : "Set your annual target"}</summary>
          <ReceiptPreview year={year}><form action={updateTaxPlan}>
            <input type="hidden" name="year" value={year} />
            <div className="tax-fields">
              <label>Annual receipts income basis (€)<input name="income" type="number" min="0" max="999999999.99" step="0.01" required defaultValue={plan ? (plan.income_cents / 100).toFixed(2) : forecast?.income ? (forecast.income.basis/100).toFixed(2) : ""} aria-describedby="income-help" /></label>
              <label>Eligible personal receipts so far (€)<input name="receipts" type="number" min="0" max="999999999.99" step="0.01" required defaultValue={plan ? (plan.receipts_cents / 100).toFixed(2) : ""} aria-describedby="receipts-help" /></label>
              <label>Receipts confirmed through<input name="receipts_as_of" type="date" min={`${year}-01-01`} max={defaultDate || `${year}-12-31`} required defaultValue={plan?.receipts_as_of ?? defaultDate} /></label>
              <label>Applicable rule<select name="regime" defaultValue={plan?.regime ?? "standard"} aria-describedby="rule-help">
                <option value="standard">Standard: 30%</option><option value="reduced">Accountant-confirmed reduced: 20%</option><option value="exempt">Accountant-confirmed exemption: 0%</option>
              </select></label>
            </div>
            <p className="foot">Income must include any applicable minimum business income. Use eligible receipts reconciled across your banks.</p>
            <details className="quiet-help"><summary>Income basis, exceptions & receipt rules</summary>
            <p id="income-help" className="foot">Use the full-year receipts income basis confirmed with your accountant: wages/pensions, business income and property. The business component cannot be below your applicable minimum net income under articles 28A–28D. Invoice turnover, VAT and bank deposits are not substitutes.</p>
            <p id="receipts-help" className="foot">Enter one consolidated eligible total from 1 January through the date above, after refunds. Reconcile all banks and foreign accounts; do not add an AADE total to the same bank receipts again. Include any legally weighted receipts only after confirmation.</p>
            <p id="rule-help" className="foot">The 20% rule requires eligible electronically paid income tax/ENFIA, loan payments and rent to exceed 60% of relevant income. Exemptions and eligibility need confirmation for your situation.</p>
            <label className="tax-checkbox"><input type="checkbox" name="seized_account" value="1" defaultChecked={Boolean(plan?.seized_account)} /> Accountant confirmed the €5,000 cap for seized accounts applies</label>
            </details>
            <label className="tax-note">Source note<input name="source_note" required maxLength={500} defaultValue={plan?.source_note ?? ""} placeholder="e.g. Eurobank + Revolut totals checked" /></label>
            <SubmitButton className="primary">Save {year} plan</SubmitButton>
          </form></ReceiptPreview>
        </details>
        <details className="quiet-help"><summary>How this estimate works</summary><p>Personal E1 receipts (049–050). Business purchases do not automatically cover it. Spending €1 solely to avoid €0.22 extra tax still costs more overall. Minimum deemed income and special deductions need accountant confirmation. <a href={TAX_RULE_SOURCE} target="_blank" rel="noreferrer">Tax rules</a> · reviewed {TAX_RULE_REVIEWED}.</p></details>
        <form action={addAuditItem} className="row" style={{ marginTop: 14 }}>
          <input type="hidden" name="topic" value="income-tax" />
          <input type="hidden" name="question" value={`Για το φορολογικό έτος ${year}, παρακαλώ επιβεβαιώστε τη βάση εισοδήματος για τις ηλεκτρονικές αποδείξεις (μαζί με τυχόν ελάχιστο εισόδημα άρθρων 28Α–28Δ), τον απαιτούμενο συντελεστή/τυχόν απαλλαγή και το επιλέξιμο σύνολο 049–050 από όλες τις τράπεζες, συμπεριλαμβανομένης της Revolut. Υπάρχουν επιλέξιμες ιατρικές δαπάνες με διπλό υπολογισμό ή υπηρεσίες με ειδική έκπτωση; Θα μειώσουν επιπλέον επαγγελματικές δαπάνες τον φόρο μου ή εφαρμόζεται το ελάχιστο εισόδημα;`} />
          <input type="hidden" name="context" value={plan && position ? `Εκτίμηση για το ${year}: βάση εισοδήματος ${formatCents(plan.income_cents)}, ηλεκτρονικές αποδείξεις ${formatCents(plan.receipts_cents)} έως ${plan.receipts_as_of}, απαιτούμενο ποσοστό ${Math.round(position.rate * 100)}%, διαφορά ${formatCents(position.gap)}, πιθανή προσαύξηση φόρου ${formatCents(position.extraTax)}. Πηγή: ${plan.source_note}` : `${year}: Δεν έχουν επιβεβαιωθεί ακόμη η βάση εισοδήματος και το σύνολο των επιλέξιμων ηλεκτρονικών αποδείξεων.`} />
          <SubmitButton pendingLabel="Adding review…">Ask accountant to confirm</SubmitButton>
          <Link href="/audit">Open queue →</Link>
        </form>
      </>}
    </section>
  );
}

export function TaxHealth({ year }: { year: number }) {
  const health = taxHealth(year);
  return <section className="panel tax-planner" id="tax-health" aria-labelledby="tax-health-title">
    <h2 id="tax-health-title">{year} · Money to collect and records to check</h2>
    <dl className="strip tax-strip">
      <div><dt>Awaiting payment</dt><dd>{formatCents(health.unpaid.cents)}</dd><span>{health.unpaid.count} issued invoices · <Link href="/invoices">check payments</Link></span></div>
      <div><dt>Overdue</dt><dd className={health.unpaid.overdue ? "warnc" : ""}>{formatCents(health.unpaid.overdue)}</dd><span>part of the unpaid total above</span></div>
      <div><dt>ΠΦΕ recorded</dt><dd>{formatCents(health.withheld)}</dd><span>issued invoices + unlinked myDATA, after credit notes</span></div>
      <div><dt>ΕΦΚΑ paid</dt><dd>{formatCents(health.efka)}</dd><span>net EUR bank payments categorised as business ΕΦΚΑ</span></div>
    </dl>
    <div className="check-list">
      <Link href={`/transactions?y=${year}&review=1`}><span>Bank transactions to review</span><b>{health.review.count}</b></Link>
      <a href="#mydata-records"><span>Vendor categories to check</span><b>{health.unclassified}</b></a>
      <a href="#mydata-records"><span>Invoices over €500 without a linked payment</span><b>{health.paymentEvidence.count}</b></a>
    </div>
    <details className="quiet-help"><summary>What these checks mean</summary><p>Missing payment matches do not prove an invoice was paid in cash or is non-deductible. Vendor categories do not confirm VAT eligibility. Withholding needs certificate confirmation; ΕΦΚΑ is net EUR bank payments only. Bank data covers {health.bankCoverage.first ?? "no dates"} to {health.bankCoverage.last ?? "no dates"}; gaps may remain.</p><p><Link href="/connect">Check bank sync</Link> · <Link href="/import">Import missing statements</Link></p></details>
    <details className="tax-inputs">
      <summary>Before buying more: Greek tax checks</summary>
      <ul className="tax-checks">
        <li><b>Personal receipts:</b> eligible consumer payments generally cover 30% of relevant income, capped at €20,000. Rent, taxes, loan repayments and transfers are not ordinary qualifying consumer receipts. Foreign payment providers can qualify; retain supporting records.</li>
        <li><b>Business income tax:</b> a real business purpose, correct bookkeeping and supporting invoices matter. Purchases over €500 net require a bank payment method. Equipment may need depreciation rather than a full immediate deduction.</li>
        <li><b>Minimum deemed income:</b> additional business expenses may not lower your assessed income if the statutory minimum still applies. The applicable business minimum also sets a floor for the business component of the personal receipts income basis. Confirm your minimum, exemptions and reductions first.</li>
        <li><b>VAT:</b> an invoice addressed to your ΑΦΜ is not enough. Restrictions can apply to hospitality, staff food and passenger cars; business and private use must be considered.</li>
        <li><b>2026 income tax:</b> the scale changed and can depend on age and dependent children. The receipts shortfall charge is only one part of the final assessment, alongside withholding, advance tax and other adjustments.</li>
        <li><b>2026 electronic-payment incentives:</b> specified medical services can count twice toward the receipts target. Certain listed services can also qualify for a 30% income deduction, capped at €5,000, subject to eligibility. That is an income deduction, not a 30% cash refund. <a href="https://www.aade.gr/sites/default/files/2025-11/O3068_2025.pdf" target="_blank" rel="noreferrer">AADE: extension through 2026</a>.</li>
      </ul>
      <p className="foot">Sources: <a href={TAX_RULE_SOURCE} target="_blank" rel="noreferrer">Ministry income tax guide</a> · <a href="https://www.aade.gr/sites/default/files/2026-03/Odigies_E1_2026_0.pdf" target="_blank" rel="noreferrer">AADE E1 instructions (2025 tax year, filed 2026)</a> · <a href="https://www.aade.gr/sites/default/files/2023-06/egxeiridio_erot_apant_may_2023.pdf" target="_blank" rel="noreferrer">AADE tax questions</a> · <a href="https://www.aade.gr/epistrofi-gia-fpa-poy-ehei-katablithei-stin-ellada" target="_blank" rel="noreferrer">AADE VAT restrictions</a>.</p>
    </details>
  </section>;
}
