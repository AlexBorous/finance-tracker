import Link from 'next/link';
import {getAlerts,alertPreferences} from '@/lib/alerts';
import {PageHeader,EmptyState} from '../ui';
import {SubmitButton} from '../feedback';
import {saveAlertPreferences,dismissAlert} from '../actions';
export default async function Alerts({searchParams}:{searchParams:Promise<{saved?:string;error?:string}>}){
 const {saved,error}=await searchParams;const alerts=getAlerts(),p=alertPreferences();
 return <><PageHeader title="Alerts" description="Spending limits and follow-ups, without the noise."/>{saved&&<p className="notice ok" role="status">Alert preferences saved.</p>}{error&&<p className="notice bad" role="alert">{error}</p>}
 {alerts.length===0?<EmptyState title="Nothing needs attention" description="New alerts appear after transactions are imported or records change."/>:<div className="alerts-list">{alerts.map(a=><article key={a.key} className="alert-item"><div><Link href={a.href}><b>{a.title}</b></Link><p>{a.detail}</p></div><form action={dismissAlert}><input name="key" value={a.key} type="hidden"/><SubmitButton pendingLabel="Dismissing…">Dismiss</SubmitButton></form></article>)}</div>}
 <details className="task-details"><summary>Notification preferences</summary><form action={saveAlertPreferences} className="form-stack" style={{marginTop:16}}>
 {([['budget','Spending limits at 80% and 100%'],['large','Large imported payments'],['invoices','Overdue client invoices'],['receipts','Year-end receipts reminders'],['banks','Bank access expiring']] as const).map(([key,label])=><label className="tax-checkbox" key={key}><input name={key} value="1" type="checkbox" defaultChecked={p[key]}/>{label}</label>)}
 <label>Large payment threshold (€)<input name="largeAmount" inputMode="decimal" defaultValue={(p.largeCents/100).toFixed(2)} required/></label>
 <div className="tax-fields"><label>Quiet hours start (Athens, 0–23)<input name="quietStart" type="number" min="0" max="23" defaultValue={p.quietStart} required/></label><label>Quiet hours end<input name="quietEnd" type="number" min="0" max="23" defaultValue={p.quietEnd} required/></label></div>
 <p className="tiny muted">Android checks periodically after you enable notifications. Delivery waits while the Mac is unreachable. Bank alerts use imported records, not live card authorisations.</p><div><SubmitButton className="primary">Save preferences</SubmitButton></div></form></details></>;
}
