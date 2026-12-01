import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {getDb} from './db';

const DEVICE_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;
const CODE_LIFETIME_MS = 5 * 60 * 1000;
export const MOBILE_CALLBACK = 'com.localfinance.tracker://auth/callback';
export function tokenHash(token:string) { return createHash('sha256').update(token).digest('hex'); }

export function createMobileDevice(name:string, now = Date.now()) {
  const id=randomBytes(12).toString('hex'),token=randomBytes(32).toString('base64url');
  const expiresAt = new Date(now + DEVICE_LIFETIME_MS).toISOString();
  getDb().prepare('INSERT INTO mobile_devices(id,name,token_hash,expires_at) VALUES (?,?,?,?)')
    .run(id,name.trim().slice(0,60)||'Android phone',tokenHash(token),expiresAt);
  return {id,token,expiresAt};
}

export function authenticateMobile(header:string|null, now = Date.now()) {
  if(!header?.startsWith('Bearer '))return null;
  const token=header.slice(7);
  if(!/^[A-Za-z0-9_-]{32,100}$/.test(token))return null;
  const hash=tokenHash(token);
  const row=getDb().prepare('SELECT id,token_hash FROM mobile_devices WHERE token_hash=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)')
    .get(hash,new Date(now).toISOString()) as {id:string;token_hash:string}|undefined;
  if(!row||!timingSafeEqual(Buffer.from(hash),Buffer.from(row.token_hash)))return null;
  getDb().prepare("UPDATE mobile_devices SET last_seen_at=datetime('now') WHERE id=?").run(row.id);
  return row.id;
}

export function validAuthorizationRequest(challenge: string, state: string) {
  return /^[A-Za-z0-9_-]{43}$/.test(challenge) && /^[A-Za-z0-9_-]{43}$/.test(state);
}

/** Only call after the browser owner has authenticated and confirmed the phone. */
export function authorizeMobile(challenge: string, state: string, name: string, now = Date.now()) {
  if (!validAuthorizationRequest(challenge,state)) throw new Error('Start sign-in from the Android app again.');
  if (!name.trim() || name.trim().length > 60) throw new Error('Enter a phone name, up to 60 characters.');
  const db = getDb();
  db.prepare('DELETE FROM mobile_authorizations WHERE expires_at<=?').run(new Date(now).toISOString());
  const code = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO mobile_authorizations(code_hash,challenge,device_name,expires_at) VALUES (?,?,?,?)')
    .run(tokenHash(code),challenge,name.trim(),new Date(now + CODE_LIFETIME_MS).toISOString());
  const callback = new URL(MOBILE_CALLBACK);
  callback.searchParams.set('code',code); callback.searchParams.set('state',state);
  return callback.href;
}

/** A one-use authorization code is useless without the phone's private PKCE verifier. */
export function exchangeMobileCode(code: string, verifier: string, now = Date.now()) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
  const db=getDb(),hash=tokenHash(code);
  return db.transaction(() => {
    const row=db.prepare('SELECT challenge,device_name FROM mobile_authorizations WHERE code_hash=? AND expires_at>?')
      .get(hash,new Date(now).toISOString()) as {challenge:string;device_name:string}|undefined;
    if (!row) return null;
    const challenge=createHash('sha256').update(verifier).digest('base64url');
    if (!timingSafeEqual(Buffer.from(challenge),Buffer.from(row.challenge))) return null;
    db.prepare('DELETE FROM mobile_authorizations WHERE code_hash=?').run(hash);
    return createMobileDevice(row.device_name,now);
  })();
}
