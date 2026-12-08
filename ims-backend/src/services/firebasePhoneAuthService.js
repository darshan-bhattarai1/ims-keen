const { createPublicKey, verify: verifySignature } = require('node:crypto');

const FIREBASE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const FIREBASE_PASSWORD_AUTH_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword';
const UNKNOWN_KEY_REFRESH_INTERVAL_MS = 30_000;

let cachedCertificates;
let certificatesExpireAt = 0;
let certificatesRequest;
let lastUnknownKeyRefresh = 0;

class InvalidFirebaseTokenError extends Error {}
class InvalidFirebaseCredentialsError extends Error {}
class FirebasePasswordVerificationUnavailableError extends Error {}
class FirebaseCertificatesUnavailableError extends Error {}

async function loadFirebaseCertificates(forceRefresh = false) {
  if (!forceRefresh && cachedCertificates && Date.now() < certificatesExpireAt) return cachedCertificates;
  if (certificatesRequest) return certificatesRequest;

  certificatesRequest = (async () => {
    let response;
    try {
      response = await fetch(FIREBASE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
    } catch (error) {
      throw new FirebaseCertificatesUnavailableError('Unable to reach Firebase signing keys', { cause: error });
    }
    if (!response.ok) throw new FirebaseCertificatesUnavailableError('Firebase signing key service returned an error');

    let certificates;
    try {
      certificates = await response.json();
    } catch (error) {
      throw new FirebaseCertificatesUnavailableError('Firebase signing key service returned invalid data', { cause: error });
    }
    if (!certificates || typeof certificates !== 'object' || Array.isArray(certificates)) {
      throw new FirebaseCertificatesUnavailableError('Firebase signing key service returned no certificates');
    }

    const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/i)?.[1]) || 300;
    cachedCertificates = certificates;
    certificatesExpireAt = Date.now() + Math.min(Math.max(maxAge, 60), 3600) * 1000;
    return cachedCertificates;
  })();

  try {
    return await certificatesRequest;
  } finally {
    certificatesRequest = null;
  }
}

function decodeJwtPart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidFirebaseTokenError('Invalid Firebase ID token');
  }
}

async function publicKeyFor(kid) {
  let certificates = await loadFirebaseCertificates();
  let certificate = certificates[kid];
  if (!certificate && Date.now() - lastUnknownKeyRefresh >= UNKNOWN_KEY_REFRESH_INTERVAL_MS) {
    lastUnknownKeyRefresh = Date.now();
    certificates = await loadFirebaseCertificates(true);
    certificate = certificates[kid];
  }
  if (typeof certificate !== 'string'
    || (!certificate.includes('BEGIN CERTIFICATE') && !certificate.includes('BEGIN PUBLIC KEY'))) {
    throw new InvalidFirebaseTokenError('Unknown Firebase signing key');
  }

  try {
    return createPublicKey(certificate);
  } catch (error) {
    throw new FirebaseCertificatesUnavailableError('Firebase signing certificate could not be loaded', { cause: error });
  }
}

async function verifyFirebaseIdToken(token, projectId, { maxAuthAgeSeconds } = {}) {
  if (typeof token !== 'string' || !token || typeof projectId !== 'string' || !projectId) {
    throw new InvalidFirebaseTokenError('Invalid Firebase ID token');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new InvalidFirebaseTokenError('Invalid Firebase ID token');

  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (!header || typeof header !== 'object' || Array.isArray(header)
    || !claims || typeof claims !== 'object' || Array.isArray(claims)
    || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new InvalidFirebaseTokenError('Unsupported Firebase ID token');
  }

  const publicKey = await publicKeyFor(header.kid);
  const signature = Buffer.from(parts[2], 'base64url');
  if (!verifySignature('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, signature)) {
    throw new InvalidFirebaseTokenError('Invalid Firebase ID token signature');
  }

  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== projectId
    || claims.iss !== `https://securetoken.google.com/${projectId}`
    || !Number.isFinite(claims.exp)
    || claims.exp <= now
    || !Number.isFinite(claims.iat)
    || claims.iat > now + 60
    || !Number.isFinite(claims.auth_time)
    || claims.auth_time > now + 60
    || (maxAuthAgeSeconds && now - claims.auth_time > maxAuthAgeSeconds)
    || typeof claims.sub !== 'string'
    || !claims.sub
    || claims.sub.length > 128) {
    throw new InvalidFirebaseTokenError('Firebase ID token claims are invalid');
  }

  return claims;
}

async function verifyFirebasePhoneIdToken(token, projectId, options) {
  const claims = await verifyFirebaseIdToken(token, projectId, options);
  if (claims.firebase?.sign_in_provider !== 'phone'
    || typeof claims.phone_number !== 'string'
    || !/^\+[1-9]\d{7,14}$/.test(claims.phone_number)) {
    throw new InvalidFirebaseTokenError('Firebase phone verification claims are invalid');
  }

  return { uid: claims.sub, phoneNumber: claims.phone_number };
}

async function verifyFirebaseEmailIdToken(token, projectId, options) {
  const claims = await verifyFirebaseIdToken(token, projectId, options);
  if (claims.firebase?.sign_in_provider !== 'password'
    || claims.email_verified !== true
    || typeof claims.email !== 'string'
    || !claims.email.trim()
    || claims.email.length > 254
    || !claims.email.includes('@')) {
    throw new InvalidFirebaseTokenError('Firebase email verification claims are invalid');
  }

  return { uid: claims.sub, email: claims.email.trim().toLowerCase() };
}

async function verifyFirebaseEmailPassword(email, password, uid, apiKey) {
  if (!email || !password || !uid || !apiKey) {
    throw new FirebasePasswordVerificationUnavailableError('Firebase password verification is not configured');
  }

  let response;
  try {
    response = await fetch(`${FIREBASE_PASSWORD_AUTH_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: false }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    throw new FirebasePasswordVerificationUnavailableError('Unable to reach Firebase password verification', { cause: error });
  }

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new FirebasePasswordVerificationUnavailableError('Firebase password verification returned invalid data', { cause: error });
  }

  if (!response.ok) {
    const code = result?.error?.message;
    if (['EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS', 'USER_DISABLED', 'USER_NOT_FOUND'].includes(code)) {
      throw new InvalidFirebaseCredentialsError('Firebase email or password is invalid');
    }
    throw new FirebasePasswordVerificationUnavailableError('Firebase password verification returned an error');
  }

  if (result?.localId !== uid || String(result.email || '').trim().toLowerCase() !== email) {
    throw new InvalidFirebaseCredentialsError('Firebase credentials do not match the verified identity');
  }
}

function resetFirebaseCertificateCache() {
  cachedCertificates = undefined;
  certificatesExpireAt = 0;
  certificatesRequest = null;
  lastUnknownKeyRefresh = 0;
}

module.exports = {
  verifyFirebasePhoneIdToken,
  verifyFirebaseEmailIdToken,
  verifyFirebaseEmailPassword,
  InvalidFirebaseTokenError,
  InvalidFirebaseCredentialsError,
  FirebasePasswordVerificationUnavailableError,
  FirebaseCertificatesUnavailableError,
  resetFirebaseCertificateCache,
};
