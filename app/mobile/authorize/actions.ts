'use server';
import { authorizeMobile } from '@/lib/mobile';
export async function approvePhone(_state:{callback?:string;error?:string},form:FormData):Promise<{callback?:string;error?:string}> {
  try {
    return {callback:authorizeMobile(String(form.get('challenge')??''),String(form.get('state')??''),String(form.get('name')??''))};
  } catch { return {error:'This request expired or is invalid. Start sign-in from the Android app again.'}; }
}
