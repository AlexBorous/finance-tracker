import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface AccessConfig { issuer: string; audience: string; email: string }
const keySets = new Map<string, JWTVerifyGetKey>();

export async function verifyAccessToken(token: string, config: AccessConfig, getKey?: JWTVerifyGetKey): Promise<void> {
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(config.issuer) || !config.audience || !config.email) {
    throw new Error('Access authentication is not configured.');
  }
  if (!getKey) {
    getKey = keySets.get(config.issuer);
    if (!getKey) {
      getKey = createRemoteJWKSet(new URL(`${config.issuer}/cdn-cgi/access/certs`));
      keySets.set(config.issuer, getKey);
    }
  }
  const { payload } = await jwtVerify(token, getKey, {
    issuer: config.issuer, audience: config.audience, algorithms: ['RS256'], requiredClaims: ['exp', 'iat', 'sub', 'email'],
  });
  if (typeof payload.email !== 'string' || payload.email.toLowerCase() !== config.email.toLowerCase() || payload.type !== 'app') {
    throw new Error('This account cannot access this workspace.');
  }
}
