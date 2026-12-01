import {getPreference} from './preferences';

export interface AadeAccountSnapshot {
  checkedAt:string;
  unregulated:number;
  regulated:number;
  overdue:number;
  source:string;
}

/** A missing or malformed observation must never be displayed as a zero debt. */
export function parseAadeAccountSnapshot(value:unknown):AadeAccountSnapshot|null {
  if(!value||typeof value!=='object')return null;
  const v=value as Record<string,unknown>;
  if(typeof v.checkedAt!=='string'||!Number.isFinite(Date.parse(v.checkedAt))||typeof v.source!=='string')return null;
  if(!['unregulated','regulated','overdue'].every(key=>Number.isSafeInteger(v[key])&&Number(v[key])>=0))return null;
  return v as unknown as AadeAccountSnapshot;
}

export function getAadeAccountSnapshot(){
  return parseAadeAccountSnapshot(getPreference('aade-account-snapshot',{}));
}
