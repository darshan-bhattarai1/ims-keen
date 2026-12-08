const { createPublicKey, verify: verifySignature } = require('node:crypto');

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const UNKNOWN_KEY_REFRESH_INTERVAL_MS = 30_000;

let cachedKeys;
let keysExpireAt = 0;
let keysRequest;
let lastUnknownKeyRefresh = 0;

class InvalidGoogleCredentialError extends Error {}
class GoogleKeysUnavailableError extends Error {}

async function loadGoogleKeys(forceRefresh = false) {
  if (!forceRefresh && cachedKeys && Date.now() < keysExpireAt) return cachedKeys;
  if (keysRequest) return keysRequest;

  keysRequest = (async () => {
    let response;
    try {
      response = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
    } catch (error) {
      throw new GoogleKeysUnavailableError('Unable to reach Google to verify sign-in', { cause: error });
    }
    if (!response.ok) throw new GoogleKeysUnavailableError('Google key service returned an error');

    let result;
    try {
      result = await response.json();
    } catch (error) {
      throw new GoogleKeysUnavailableError('Google key service returned invalid data', { cause: error });
    }
    if (!Array.isArray(result.keys)) throw new GoogleKeysUnavailableError('Google key service returned no signing keys');

    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1]) || 300;
    cachedKeys = result.keys;
    keysExpireAt = Date.now() + Math.min(Math.max(maxAge, 60), 3600) * 1000;
    return cachedKeys;
  })();

  try {
    return await keysRequest;
  } finally {
    keysRequest = null;
  }
}

function decodeJwtPart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidGoogleCredentialError('Invalid Google credential');
  }
}

function findGoogleSigningKey(keys, kid) {
  return keys.find((key) => key && typeof key === 'object'
    && key.kid === kid
    && key.kty === 'RSA'
    && (!key.use || key.use === 'sig')
    && (!key.alg || key.alg === 'RS256')
    && (!key.key_ops || key.key_ops.includes('verify')));
}

async function publicKeyFor(kid) {
  let keys = await loadGoogleKeys();
  let jwk = findGoogleSigningKey(keys, kid);
  if (!jwk && Date.now() - lastUnknownKeyRefresh >= UNKNOWN_KEY_REFRESH_INTERVAL_MS) {
    lastUnknownKeyRefresh = Date.now();
    keys = await loadGoogleKeys(true);
    jwk = findGoogleSigningKey(keys, kid);
  }
  if (!jwk) throw new InvalidGoogleCredentialError('Unknown Google signing key');

  try {
    return createPublicKey({ key: jwk, format: 'jwk' });
  } catch (error) {
    throw new GoogleKeysUnavailableError('Google signing key could not be loaded', { cause: error });
  }
}

async function verifyGoogleIdToken(credential, clientId) {
  if (typeof credential !== 'string' || typeof clientId !== 'string' || !clientId) {
    throw new InvalidGoogleCredentialError('Invalid Google credential');
  }
  const parts = credential.split('.');
  if (parts.length !== 3) throw new InvalidGoogleCredentialError('Invalid Google credential');

  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (!header || typeof header !== 'object' || Array.isArray(header)
    || !claims || typeof claims !== 'object' || Array.isArray(claims)
    || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new InvalidGoogleCredentialError('Unsupported Google credential');
  }

  const publicKey = await publicKeyFor(header.kid);
  const signature = Buffer.from(parts[2], 'base64url');
  const isValid = verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, signature);
  if (!isValid) throw new InvalidGoogleCredentialError('Invalid Google credential signature');

  const now = Math.floor(Date.now() / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
    || !audiences.includes(clientId)
    || (Array.isArray(claims.aud) && claims.azp !== clientId)
    || (claims.azp && claims.azp !== clientId)
    || !Number.isFinite(claims.exp)
    || claims.exp <= now
    || !Number.isFinite(claims.iat)
    || claims.iat > now + 60
    || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now + 60))
    || typeof claims.sub !== 'string'
    || !claims.sub
    || claims.sub.length > 255
    || typeof claims.email !== 'string'
    || !claims.email.trim()
    || !claims.email.includes('@')
    || claims.email.length > 254
    || !(claims.email_verified === true || claims.email_verified === 'true')) {
    throw new InvalidGoogleCredentialError('Google credential claims are invalid');
  }

  return {
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: (typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim() : claims.email.split('@')[0]).slice(0, 120),
  };
}

function resetGoogleKeyCache() {
  cachedKeys = undefined;
  keysExpireAt = 0;
  keysRequest = null;
  lastUnknownKeyRefresh = 0;
}

module.exports = {
  verifyGoogleIdToken,
  InvalidGoogleCredentialError,
  GoogleKeysUnavailableError,
  resetGoogleKeyCache,
};
