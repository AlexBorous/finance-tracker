import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose';
import { verifyAccessToken } from '../../lib/access';

const config = {issuer:'https://finance-test.cloudflareaccess.com', audience:'finance-test', email:'owner@example.com'};
const {privateKey, publicKey} = await generateKeyPair('RS256');
const keys = createLocalJWKSet({keys:[{...await exportJWK(publicKey), kid:'test', alg:'RS256'}]});
async function token(overrides: Record<string, unknown> = {}) {
  return new SignJWT({email:config.email, type:'app', iss:config.issuer, aud:config.audience, sub:'owner', iat:Math.floor(Date.now()/1000), exp:Math.floor(Date.now()/1000)+600, ...overrides})
    .setProtectedHeader({alg:'RS256', kid:'test'}).sign(privateKey);
}
await verifyAccessToken(await token(), config, keys);
for (const claims of [{email:'intruder@example.com'}, {aud:'another-app'}, {iss:'https://other.cloudflareaccess.com'}, {exp:1}, {type:'service'}, {email:null}, {exp:undefined}]) {
  await assert.rejects(() => token(claims).then(jwt => verifyAccessToken(jwt, config, keys)));
}
await assert.rejects(() => verifyAccessToken('forged.jwt.token', config, keys));
await assert.rejects(() => verifyAccessToken('invalid', {...config, audience:''}, keys));
console.log('Access JWT: owner, signature, issuer, audience, expiry and token type: ok');
