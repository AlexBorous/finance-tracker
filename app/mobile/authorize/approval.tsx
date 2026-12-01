'use client';
import {useActionState} from 'react';
import {approvePhone} from './actions';
import {SubmitButton} from '../../feedback';
export function PhoneApproval({challenge,state}:{challenge:string;state:string}) {
  const [result,action]=useActionState(approvePhone,{});
  if (result.callback) return <div className="panel"><h2>Return to your phone</h2><p>This sign-in link expires in five minutes and can only be used by the app that started it.</p><a className="button" href={result.callback}>Open Finance for Android</a></div>;
  return <form action={action} className="panel form-stack"><input type="hidden" name="challenge" value={challenge}/><input type="hidden" name="state" value={state}/><label>Phone name<input name="name" defaultValue="Android phone" required maxLength={60}/></label><p>This phone can read your workspace, categorize transactions, save notes, flag accountant questions and upload receipts for 90 days. Revoke access at any time from Android app settings on this website.</p><SubmitButton pendingLabel="Connecting…">Connect this phone</SubmitButton>{result.error&&<p role="alert">{result.error}</p>}</form>;
}
