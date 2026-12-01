import { getDb } from './db';
export function getPreference<T>(key:string,fallback:T):T {
 const row=getDb().prepare('SELECT value FROM app_settings WHERE key=?').get(key) as {value:string}|undefined;
 if(!row)return fallback;try{return {...fallback,...JSON.parse(row.value)};}catch{return fallback;}
}
export function savePreference(key:string,value:unknown){getDb().prepare(`INSERT INTO app_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')`).run(key,JSON.stringify(value));}
