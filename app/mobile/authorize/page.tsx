import {PageHeader} from '../../ui';
import {validAuthorizationRequest} from '@/lib/mobile';
import {PhoneApproval} from './approval';
export const dynamic='force-dynamic';
export default async function AuthorizePhone({searchParams}:{searchParams:Promise<{challenge?:string;state?:string}>}) {
  const {challenge='',state=''}=await searchParams;
  return <><PageHeader title="Connect Finance for Android" description="Approve the phone that opened this browser."/>{validAuthorizationRequest(challenge,state)?<PhoneApproval challenge={challenge} state={state}/>:<p>Open the Android app and choose Sign in to start a new connection.</p>}</>;
}
