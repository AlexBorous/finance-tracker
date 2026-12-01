import {cashPlan} from '@/lib/planning';
import {NextResponse} from 'next/server';
import {authenticateMobile} from '@/lib/mobile';
import {getAlerts,alertPreferences} from '@/lib/alerts';
import {taxForecast} from '@/lib/forecast';
import {athensDate} from '@/lib/tax-plan';
import {getDb} from '@/lib/db';
export const dynamic='force-dynamic';
export function GET(request:Request){
 if(!authenticateMobile(request.headers.get('authorization')))return NextResponse.json({error:'Sign in again.'},{status:401,headers:{'Cache-Control':'no-store'}});
 const today=athensDate(),year=Number(today.slice(0,4)),f=taxForecast(year);
 const tx=getDb().prepare(`SELECT id,date,description,amount_cents,currency,scope FROM transactions WHERE date<=? AND currency='EUR' ORDER BY date DESC,id DESC LIMIT 30`).all(today);
 const {quietStart,quietEnd}=alertPreferences();
 return NextResponse.json({version:1,generatedAt:new Date().toISOString(),year,cash:cashPlan(),tax:{total:f.total,incomeAdditional:f.income?.additional??null,vatRemaining:f.vatRemaining,receiptCharge:f.receiptsKnown?f.receiptCharge:null,recordedVatDifference:f.vat.position,recordedProfit:f.recordedProfit,age:f.inputs.age,children:f.inputs.children},alerts:getAlerts(),notifications:{quietStart,quietEnd,timeZone:'Europe/Athens'},transactions:tx},{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
