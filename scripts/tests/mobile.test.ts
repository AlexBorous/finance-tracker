import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'finance-mobile-test-'));
process.env.FINANCE_DB=path.join(dir,'test.db');
const {getDb}=await import('../../lib/db');
const {authorizeMobile,exchangeMobileCode,authenticateMobile,createMobileDevice,validAuthorizationRequest}=await import('../../lib/mobile');
const db=getDb();
try {
  const verifier=randomBytes(32).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url'),state=randomBytes(32).toString('base64url');
  assert.ok(validAuthorizationRequest(challenge,state));
  assert.ok(!validAuthorizationRequest('bad',state));
  const now=Date.now();
  const callback=new URL(authorizeMobile(challenge,state,'Test phone',now));
  assert.equal(callback.protocol,'com.localfinance.tracker:');
  assert.equal(callback.searchParams.get('state'),state);
  const code=callback.searchParams.get('code')!;
  assert.equal(exchangeMobileCode(code,randomBytes(32).toString('base64url'),now),null,'Wrong PKCE verifier must not redeem the code.');
  const device=exchangeMobileCode(code,verifier,now)!;
  assert.ok(device);
  assert.equal(exchangeMobileCode(code,verifier,now),null,'Authorization codes must be single-use.');
  assert.equal(authenticateMobile(`Bearer ${device.token}`,now),device.id);
  assert.equal(authenticateMobile(`Bearer ${device.token}`,now+91*86400_000),null,'Device sessions expire.');
  db.prepare("UPDATE mobile_devices SET revoked_at=datetime('now') WHERE id=?").run(device.id);
  assert.equal(authenticateMobile(`Bearer ${device.token}`,now),null);
  const expired=new URL(authorizeMobile(challenge,state,'Expired phone',now)).searchParams.get('code')!;
  assert.equal(exchangeMobileCode(expired,verifier,now+6*60_000),null);
  const row=db.prepare('SELECT * FROM mobile_devices WHERE id=?').get(device.id) as Record<string,unknown>;
  assert.ok(!Object.values(row).includes(device.token),'Only token hashes are persisted.');
  const direct=createMobileDevice('Local prototype',now);
  assert.equal(authenticateMobile(`Bearer ${direct.token}`,now),direct.id);
  console.log('Mobile security: PKCE, one-use codes, expiry, revocation and hashed storage: ok');
} finally { db.close(); fs.rmSync(dir,{recursive:true,force:true}); }
