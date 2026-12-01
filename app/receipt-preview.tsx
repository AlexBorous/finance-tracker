"use client";
import { useState } from 'react';
import { formatCents } from '@/lib/money';
import { euroInput } from '@/lib/vat';
import { athensDate,receiptPosition,type ReceiptRegime } from '@/lib/tax-plan';

/** Financial values update instantly. Saving remains an explicit action. */
export function ReceiptPreview({year,children}:{year:number;children:React.ReactNode}){
  const [preview,setPreview]=useState<{gap:number;extraTax:number}|null>(null);
  return <div onChange={(event)=>{
    const form=(event.target as HTMLElement).closest('form');if(!form)return;
    const data=new FormData(form);const income=euroInput(String(data.get('income')??''));const receipts=euroInput(String(data.get('receipts')??''));
    if(income===null||income<0||receipts===null||receipts<0){setPreview(null);return;}
    const regime=String(data.get('regime')??'standard') as ReceiptRegime;
    const result=receiptPosition({year,income_cents:income,receipts_cents:receipts,receipts_as_of:athensDate(),regime,seized_account:data.get('seized_account')==='1'?1:0,source_note:''});
    setPreview({gap:result.gap,extraTax:result.extraTax});
  }}>{preview&&<output className="receipt-preview" aria-live="polite"><span>Preview · not saved</span><b>{formatCents(preview.gap)} left to cover</b><small>Potential extra tax: {formatCents(preview.extraTax)}</small></output>}{children}</div>;
}
