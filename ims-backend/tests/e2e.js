require('dotenv').config();
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const os = require('node:os');
const { generateKeyPairSync, sign } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { getDemoPassword, seedAdmin } = require('../src/seed');
const User = require('../src/models/User');
const { escapeCsvCell } = require('../src/controllers/reportsController');
const testAdminInvitationLifecycle = require('./adminInvitationLifecycle');
const testInventoryReliability = require('./inventoryRollback');
const testGoogleAdminAccess = require('./googleAdminAccess');
const { errorHandler } = require('../src/middleware/errors');
const { protect, requireSuperAdmin, requireVerifiedCustomer } = require('../src/middleware/auth');
const { isSuperAdmin } = require('../src/utils/adminAuthorization');
const { findOrCreateGoogleCustomer } = require('../src/services/googleAccountService');
const { configurePassport, googleOAuthConfigured } = require('../src/config/passport');
const authController = require('../src/controllers/authController');
const {
  verifyFirebasePhoneIdToken,
  verifyFirebaseEmailIdToken,
  InvalidFirebaseTokenError,
  resetFirebaseCertificateCache,
} = require('../src/services/firebasePhoneAuthService');

const api = process.env.API_URL || 'http://127.0.0.1:5055/api';
const backendRoot = path.resolve(__dirname, '..');
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/nk-gupta-ims';
const testJwtSecret = process.env.JWT_SECRET || 'local-development-only-secret-do-not-use-in-production';

async function request(pathname, { token, method = 'GET', body, form, headers = {}, base = api } = {}) {
  const requestHeaders = {
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  };
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: requestHeaders,
    ...(form !== undefined ? { body: form } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = text; }
  return { response, data };
}

async function expectOk(pathname, options) {
  const result = await request(pathname, options);
  assert.ok(result.response.ok, `${options?.method || 'GET'} ${pathname} failed (${result.response.status}): ${JSON.stringify(result.data)}`);
  return result.data;
}

async function expectStatus(pathname, status, options) {
  const result = await request(pathname, options);
  assert.equal(result.response.status, status, `${options?.method || 'GET'} ${pathname} expected ${status}, received ${result.response.status}: ${JSON.stringify(result.data)}`);
  return result;
}

async function login(email, password, role, base = api) {
  const endpoint = role === 'admin' ? '/auth/admin/login' : '/auth/login';
  const result = await expectOk(endpoint, { method: 'POST', body: { email, password }, base });
  assert.ok(result.token, 'Login must return a JWT');
  assert.equal(Object.hasOwn(result.data, 'password'), false, 'Passwords must never be returned');
  return { token: result.token, user: result.data };
}

async function testGooglePassportConfiguration() {
  const { Passport } = require('passport');
  const passport = new Passport();
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const originalCallbackUrl = process.env.GOOGLE_CALLBACK_URL;
  const originalClientOrigin = process.env.CLIENT_ORIGIN;
  const originalNodeEnv = process.env.NODE_ENV;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_CALLBACK_URL;
  try {
    assert.equal(googleOAuthConfigured(), false);
    configurePassport(passport);
    assert.equal(passport._strategy('google'), undefined, 'Passport should not register an incomplete Google configuration');
    process.env.GOOGLE_CLIENT_ID = 'google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
    process.env.GOOGLE_CALLBACK_URL = 'http://localhost:5055/api/auth/google/callback';
    process.env.CLIENT_ORIGIN = 'http://localhost:5180';
    process.env.NODE_ENV = 'development';
    assert.equal(googleOAuthConfigured(), true);
    configurePassport(passport);
    const strategy = passport._strategy('google');
    assert.ok(strategy, 'Passport should register the Google OAuth strategy');
    assert.equal(strategy._pkceMethod, 'S256', 'The authorization flow should use PKCE');
    assert.equal(strategy._stateStore.constructor.name, 'PKCESessionStore', 'OAuth state should be session-bound');
    assert.equal(strategy._callbackURL, 'http://localhost:5180/api/auth/google/callback');

    process.env.NODE_ENV = 'production';
    const productionPassport = new Passport();
    configurePassport(productionPassport);
    assert.equal(
      productionPassport._strategy('google')._callbackURL,
      'https://nk-gupta-stores.vercel.app/api/auth/google/callback',
      'Production must use the storefront proxy for the Google callback',
    );
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    if (originalClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = originalClientSecret;
    if (originalCallbackUrl === undefined) delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = originalCallbackUrl;
    if (originalClientOrigin === undefined) delete process.env.CLIENT_ORIGIN;
    else process.env.CLIENT_ORIGIN = originalClientOrigin;
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
}

async function testGoogleAccountRules() {
  const originalFindOne = User.findOne;
  const preRegisteredUser = {
    id: 'victim-id',
    role: 'customer',
    isActive: true,
    email: 'victim@example.com',
    emailVerified: false,
    googleId: undefined,
    password: 'attacker-prehijack-hash',
    tokenVersion: 0,
    async save() {
      if (this.password !== 'attacker-prehijack-hash') this.tokenVersion += 1;
    },
  };
  User.findOne = (filter) => ({
    select: async () => filter.googleId
      ? null
      : filter.email === preRegisteredUser.email ? preRegisteredUser : null,
  });
  try {
    const linkedUser = await findOrCreateGoogleCustomer({
      id: 'google-sub-victim',
      displayName: 'Victim User',
      emails: [{ value: 'Victim@example.com', verified: true }],
    });
    assert.equal(linkedUser.googleId, 'google-sub-victim');
    assert.equal(preRegisteredUser.emailVerified, true);
    assert.notEqual(preRegisteredUser.password, 'attacker-prehijack-hash', 'Linking Google to an unverified account must rotate the pre-existing password');
    assert.equal(preRegisteredUser.tokenVersion, 1, 'Linking Google to an unverified account must invalidate prior JWT sessions');
    await assert.rejects(
      findOrCreateGoogleCustomer({
        id: 'unverified-google-user',
        displayName: 'Unverified User',
        emails: [{ value: 'unverified@example.com', verified: false }],
      }),
      (error) => error.code === 'GOOGLE_IDENTITY_INVALID',
    );
  } finally {
    User.findOne = originalFindOne;
  }
}

async function testFirebasePhoneTokenVerification() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyId = 'firebase-test-key';
  const certificate = publicKey.export({ type: 'spki', format: 'pem' });
  const originalFetch = global.fetch;
  let fetchCount = 0;
  global.fetch = async () => {
    fetchCount += 1;
    return {
      ok: true,
      headers: { get: () => 'public, max-age=300' },
      async json() { return { [keyId]: certificate }; },
    };
  };
  const createToken = (claims, key = privateKey) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: keyId })).toString('base64url');
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const content = `${header}.${payload}`;
    return `${content}.${sign('RSA-SHA256', Buffer.from(content), key).toString('base64url')}`;
  };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    aud: 'nk-stores-firebase',
    iss: 'https://securetoken.google.com/nk-stores-firebase',
    sub: 'firebase-phone-user-123',
    phone_number: '+9779812345678',
    firebase: {
      identities: { phone: ['+9779812345678'] },
      sign_in_provider: 'phone',
    },
    auth_time: now - 20,
    iat: now - 20,
    exp: now + 3600,
  };

  resetFirebaseCertificateCache();
  try {
    const identity = await verifyFirebasePhoneIdToken(createToken(claims), 'nk-stores-firebase');
    assert.deepEqual(identity, { uid: claims.sub, phoneNumber: claims.phone_number });
    await assert.rejects(
      verifyFirebasePhoneIdToken(createToken({ ...claims, aud: 'another-project' }), 'nk-stores-firebase'),
      InvalidFirebaseTokenError,
    );
    await assert.rejects(
      verifyFirebasePhoneIdToken(createToken({ ...claims, firebase: { sign_in_provider: 'password' } }), 'nk-stores-firebase'),
      InvalidFirebaseTokenError,
    );
    const emailClaims = {
      ...claims,
      sub: 'firebase-email-user-123',
      email: 'Customer@Example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'password' },
    };
    const emailIdentity = await verifyFirebaseEmailIdToken(createToken(emailClaims), 'nk-stores-firebase', { maxAuthAgeSeconds: 300 });
    assert.deepEqual(emailIdentity, { uid: emailClaims.sub, email: 'customer@example.com' });
    await assert.rejects(
      verifyFirebaseEmailIdToken(createToken({ ...emailClaims, auth_time: now - 600 }), 'nk-stores-firebase', { maxAuthAgeSeconds: 300 }),
      InvalidFirebaseTokenError,
    );
    await assert.rejects(
      verifyFirebaseEmailIdToken(createToken({ ...emailClaims, email_verified: false }), 'nk-stores-firebase'),
      InvalidFirebaseTokenError,
    );
    await assert.rejects(
      verifyFirebaseEmailIdToken(createToken({ ...emailClaims, firebase: { sign_in_provider: 'phone' } }), 'nk-stores-firebase'),
      InvalidFirebaseTokenError,
    );
    assert.equal(fetchCount, 1, 'Firebase signing certificates should be cached');
  } finally {
    global.fetch = originalFetch;
    resetFirebaseCertificateCache();
  }
}

async function testFirebaseLoginIdentityBinding() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keyId = 'firebase-login-test-key';
  const certificate = publicKey.export({ type: 'spki', format: 'pem' });
  const originalFetch = global.fetch;
  const originalFindOne = User.findOne;
  const originalProjectId = process.env.FIREBASE_PROJECT_ID;
  const originalApiKey = process.env.FIREBASE_WEB_API_KEY;
  const originalJwtSecret = process.env.JWT_SECRET;
  const firebaseUid = 'firebase-login-user';
  const firebasePassword = 'CorrectFirebasePass123!';
  const now = Math.floor(Date.now() / 1000);
  const createToken = (sub = firebaseUid) => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: keyId })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      aud: 'nk-stores-firebase',
      iss: 'https://securetoken.google.com/nk-stores-firebase',
      sub,
      email: 'firebase-user@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'password' },
      auth_time: now - 20,
      iat: now - 20,
      exp: now + 3600,
    })).toString('base64url');
    const content = `${header}.${payload}`;
    return `${content}.${sign('RSA-SHA256', Buffer.from(content), privateKey).toString('base64url')}`;
  };
  const createResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  });
  const localPasswordHash = 'unchanged-local-password-hash';
  const user = {
    id: 'firebase-user-id',
    email: 'firebase-user@example.com',
    role: 'customer',
    isActive: true,
    firebaseUid: undefined,
    emailVerified: false,
    tokenVersion: 4,
    password: localPasswordHash,
    saveCount: 0,
    async comparePassword(password) { return password === firebasePassword; },
    async save() { this.saveCount += 1; },
  };

  global.fetch = async (url, options) => {
    if (url === 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com') {
      return {
        ok: true,
        headers: { get: () => 'public, max-age=300' },
        async json() { return { [keyId]: certificate }; },
      };
    }
    const body = JSON.parse(options.body);
    assert.equal(body.returnSecureToken, false, 'Credential verification must not mint another Firebase token');
    if (body.password !== firebasePassword) {
      return { ok: false, async json() { return { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }; } };
    }
    return {
      ok: true,
      async json() { return { localId: firebaseUid, email: 'firebase-user@example.com' }; },
    };
  };
  process.env.FIREBASE_PROJECT_ID = 'nk-stores-firebase';
  process.env.FIREBASE_WEB_API_KEY = 'test-firebase-web-key';
  process.env.JWT_SECRET = testJwtSecret;
  resetFirebaseCertificateCache();

  try {
    User.findOne = (filter) => ({
      select: async () => {
        if (filter._id) return null;
        if (filter.firebaseUid) return filter.firebaseUid === user.firebaseUid ? user : null;
        if (filter.email) return filter.email === user.email ? user : null;
        return null;
      },
    });

    const attackerResponse = createResponse();
    await authController.firebaseLogin({
      body: { firebaseIdToken: createToken(), password: 'AttackerChosen123!', role: 'customer' },
    }, attackerResponse, (error) => { throw error; });
    assert.equal(attackerResponse.statusCode, 401, 'A Firebase token alone must not authorize an arbitrary backend password');
    assert.equal(user.firebaseUid, undefined, 'Invalid Firebase credentials must not link the account');
    assert.equal(user.password, localPasswordHash, 'Invalid Firebase credentials must not change the backend password');

    const loginResponse = createResponse();
    await authController.firebaseLogin({
      body: { firebaseIdToken: createToken(), password: firebasePassword, role: 'customer' },
    }, loginResponse, (error) => { throw error; });
    assert.equal(loginResponse.statusCode, 200);
    assert.equal(user.firebaseUid, firebaseUid, 'Firebase login must bind the verified Firebase UID');
    assert.equal(user.tokenVersion, 5, 'Binding a Firebase identity must invalidate existing API sessions');
    assert.equal(user.password, localPasswordHash, 'Firebase login must retain a matching verified password');
    assert.ok(loginResponse.body?.token);

    const linkedLoginResponse = createResponse();
    await authController.firebaseLogin({
      body: { firebaseIdToken: createToken(), password: firebasePassword, role: 'customer' },
    }, linkedLoginResponse, (error) => { throw error; });
    assert.equal(linkedLoginResponse.statusCode, 200, 'A linked Firebase identity should continue to authenticate');
    assert.equal(user.tokenVersion, 5, 'Subsequent Firebase logins must not invalidate sessions again');
    assert.equal(user.password, localPasswordHash);

    const differentUidResponse = createResponse();
    await authController.firebaseLogin({
      body: { firebaseIdToken: createToken('different-firebase-user'), password: firebasePassword, role: 'customer' },
    }, differentUidResponse, (error) => { throw error; });
    assert.equal(differentUidResponse.statusCode, 401, 'A different Firebase UID must not take over a linked email');

    const verificationUser = {
      ...user,
      id: 'firebase-verified-user-id',
      firebaseUid: undefined,
      emailVerified: false,
      tokenVersion: 0,
      saveCount: 0,
      async save() { this.saveCount += 1; },
    };
    User.findOne = () => ({ select: async () => null });
    const verifyResponse = createResponse();
    await authController.verifyEmail({
      body: { firebaseIdToken: createToken('firebase-verified-user') },
      user: verificationUser,
    }, verifyResponse, (error) => { throw error; });
    assert.equal(verifyResponse.statusCode, 200);
    assert.equal(verificationUser.firebaseUid, 'firebase-verified-user');
    assert.equal(verificationUser.tokenVersion, 1);
    assert.ok(verifyResponse.body?.token, 'Email verification must return a replacement API token after binding');
  } finally {
    global.fetch = originalFetch;
    User.findOne = originalFindOne;
    if (originalProjectId === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = originalProjectId;
    if (originalApiKey === undefined) delete process.env.FIREBASE_WEB_API_KEY;
    else process.env.FIREBASE_WEB_API_KEY = originalApiKey;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
    resetFirebaseCertificateCache();
  }
}

function runNode(args, env = {}) {
  return spawnSync(process.execPath, args, {
    cwd: backendRoot,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 10000,
  });
}

function testStartupAndConfig() {
  const seedSource = fs.readFileSync(path.join(backendRoot, 'src', 'seed.js'), 'utf8');
  assert.doesNotMatch(seedSource, /console\.(log|info|warn)\([^)]*(demoPassword|SEED_DEMO_PASSWORD)/i,
    'Seed output must not print the demo-customer password');

  for (const uploadDirectory of [path.parse(backendRoot).root, backendRoot, path.dirname(backendRoot)]) {
    const unsafeUploadDirectory = runNode(
      ['-e', "require('./src/config/uploads').resolveUploadDirectory()"],
      { UPLOAD_DIR: uploadDirectory },
    );
    assert.notEqual(unsafeUploadDirectory.status, 0, 'Upload storage must not use a broad directory');
    assert.match(`${unsafeUploadDirectory.stdout}${unsafeUploadDirectory.stderr}`, /dedicated directory named uploads/);
  }
  const uploadConfigDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ims-upload-config-'));
  try {
    const uploadSymlink = path.join(uploadConfigDirectory, 'uploads');
    fs.symlinkSync(backendRoot, uploadSymlink, 'dir');
    const unsafeSymlink = runNode(
      ['-e', "require('./src/config/uploads').resolveUploadDirectory()"],
      { UPLOAD_DIR: uploadSymlink },
    );
    assert.notEqual(unsafeSymlink.status, 0, 'Upload storage must not follow a symlink');
    assert.match(`${unsafeSymlink.stdout}${unsafeSymlink.stderr}`, /real directory, not a symbolic link/);
  } finally {
    fs.rmSync(uploadConfigDirectory, { recursive: true, force: true });
  }

  for (const secret of ['short', 'replace-with-a-long-random-secret']) {
    const result = runNode(['src/server.js'], { MONGODB_URI: mongoUri, JWT_SECRET: secret });
    assert.equal(result.status, 1, 'API startup must reject short and placeholder JWT secrets');
    assert.match(`${result.stdout}${result.stderr}`, /JWT_SECRET must be at least 32 characters/);
  }
  const refusedSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'false',
    MONGODB_URI: mongoUri,
  });
  assert.equal(refusedSeed.status, 1, 'Production seed must be refused unless explicitly allowed');
  assert.match(`${refusedSeed.stdout}${refusedSeed.stderr}`, /Production seeding is disabled/);
  const incompleteProductionSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'true',
    SEED_ADMIN_PASSWORD: '',
    MONGODB_URI: mongoUri,
  });
  assert.equal(incompleteProductionSeed.status, 1);
  assert.match(`${incompleteProductionSeed.stdout}${incompleteProductionSeed.stderr}`, /Set SEED_ADMIN_PASSWORD/);
  const defaultPasswordProductionSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'true',
    SEED_ADMIN_PASSWORD: 'Admin123!',
    MONGODB_URI: mongoUri,
  });
  assert.equal(defaultPasswordProductionSeed.status, 1, 'Production seed must reject the public development admin password');
  assert.match(`${defaultPasswordProductionSeed.stdout}${defaultPasswordProductionSeed.stderr}`, /must not use the development default/);

  const wildcardCors = runNode(['-e', "require('./src/app')"], {
    NODE_ENV: 'test',
    CLIENT_ORIGIN: '*',
  });
  assert.equal(wildcardCors.status, 1, 'Credentialed CORS must reject a wildcard origin');
  assert.match(`${wildcardCors.stdout}${wildcardCors.stderr}`, /CLIENT_ORIGIN cannot be \*/);
  const proxyConfig = runNode(['-e', "process.stdout.write(String(require('./src/app').get('trust proxy')))"], {
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5180',
    TRUST_PROXY: 'loopback',
  });
  assert.equal(proxyConfig.status, 0);
  assert.equal(proxyConfig.stdout, 'loopback', 'TRUST_PROXY must configure Express trust proxy');
}

function testProductionVerificationDefault() {
  const previousEnvironment = process.env.NODE_ENV;
  const previousSetting = process.env.REQUIRE_CUSTOMER_VERIFICATION;
  try {
    delete process.env.REQUIRE_CUSTOMER_VERIFICATION;
    for (const environment of ['production', 'staging', undefined]) {
      if (environment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = environment;
      const response = {
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
      };
      let nextCalled = false;
      requireVerifiedCustomer(
        { user: { role: 'customer', phoneVerified: false, emailVerified: false } },
        response,
        () => { nextCalled = true; },
      );
      assert.equal(response.statusCode, 403, `${environment || 'unset'} must require customer verification by default`);
      assert.equal(nextCalled, false);
    }

    process.env.NODE_ENV = 'production';
    const emailVerifiedResponse = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let emailVerifiedNextCalled = false;
    requireVerifiedCustomer(
      { user: { role: 'customer', phoneVerified: false, emailVerified: true } },
      emailVerifiedResponse,
      () => { emailVerifiedNextCalled = true; },
    );
    assert.equal(emailVerifiedNextCalled, true, 'Production customer actions must not require phone verification');

    process.env.NODE_ENV = 'development';
    const developmentResponse = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let developmentNextCalled = false;
    requireVerifiedCustomer(
      { user: { role: 'customer', phoneVerified: false, emailVerified: false } },
      developmentResponse,
      () => { developmentNextCalled = true; },
    );
    assert.equal(developmentNextCalled, true, 'Development must retain the existing unverified-customer workflow');
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousSetting === undefined) delete process.env.REQUIRE_CUSTOMER_VERIFICATION;
    else process.env.REQUIRE_CUSTOMER_VERIFICATION = previousSetting;
  }
}

function testSuperAdminAuthorizationAndPrivacy() {
  const previousSuperAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  const previousSeedAdminEmail = process.env.SEED_ADMIN_EMAIL;
  try {
    process.env.SUPER_ADMIN_EMAIL = 'owner@example.com';
    assert.equal(isSuperAdmin({ role: 'admin', email: 'owner@example.com' }), true);
    assert.equal(isSuperAdmin({ role: 'admin', email: 'manager@example.com' }), false);
    assert.equal(isSuperAdmin({ role: 'customer', email: 'owner@example.com' }), false);

    const accessResponse = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let nextCalled = false;
    requireSuperAdmin(
      { user: { role: 'admin', email: 'manager@example.com' } },
      accessResponse,
      () => { nextCalled = true; },
    );
    assert.equal(accessResponse.statusCode, 403, 'Regular administrators must not access the super-admin workflow');
    assert.equal(nextCalled, false);

    const approvedAdmin = new User({
      name: 'Approved Admin',
      email: 'manager@example.com',
      password: 'TestPassword123!',
      role: 'admin',
      adminAccess: {
        status: 'approved',
        reviewedBy: '507f1f77bcf86cd799439011',
        reviewNote: 'Private review note',
      },
    }).toJSON();
    assert.equal(approvedAdmin.isSuperAdmin, false);
    assert.equal(Object.hasOwn(approvedAdmin, 'adminAccess'), false, 'Approved administrators must not see reviewer details');
  } finally {
    if (previousSuperAdminEmail === undefined) delete process.env.SUPER_ADMIN_EMAIL;
    else process.env.SUPER_ADMIN_EMAIL = previousSuperAdminEmail;
    if (previousSeedAdminEmail === undefined) delete process.env.SEED_ADMIN_EMAIL;
    else process.env.SEED_ADMIN_EMAIL = previousSeedAdminEmail;
  }
}

async function testProtectedTokensRequireVersion() {
  const originalFindById = User.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  User.findById = () => ({
    select: async () => ({
      id: 'token-version-test-user',
      isActive: true,
      passwordChangedAt: null,
      tokenVersion: 1,
    }),
  });
  process.env.JWT_SECRET = testJwtSecret;

  const verifyPayload = async (payload) => {
    const token = jwt.sign(payload, testJwtSecret, { algorithm: 'HS256' });
    const response = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let nextCalled = false;
    await protect(
      { headers: { authorization: `Bearer ${token}` } },
      response,
      () => { nextCalled = true; },
    );
    return { response, nextCalled };
  };

  try {
    for (const payload of [
      { sub: 'token-version-test-user', role: 'customer' },
      { sub: 'token-version-test-user', role: 'customer', tv: '1' },
      { sub: 'token-version-test-user', role: 'customer', tv: 0 },
      { sub: 'token-version-test-user', role: 'customer', tv: 1.5 },
      { sub: 'token-version-test-user', role: 'customer', tv: -1 },
    ]) {
      const { response, nextCalled } = await verifyPayload(payload);
      assert.equal(response.statusCode, 401, 'Missing or invalid token versions must be rejected');
      assert.equal(response.body.message, 'Session invalidated; sign in again');
      assert.equal(nextCalled, false);
    }

    const valid = await verifyPayload({
      sub: 'token-version-test-user',
      role: 'customer',
      tv: 1,
    });
    assert.equal(valid.nextCalled, true, 'A matching token version must remain valid');
  } finally {
    User.findById = originalFindById;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  }
}

async function testProductionAdminPasswordRotation() {
  const originalFindOne = User.findOne;
  const originalFind = User.find;
  const originalEnvironment = process.env.NODE_ENV;
  const existingAdmin = {
    id: 'production-admin',
    password: 'old-development-password-hash',
    saved: false,
    async comparePassword() { return false; },
    async save() { this.saved = true; },
  };
  const legacyAdmin = {
    id: 'legacy-admin',
    email: 'admin@example.com',
    password: 'legacy-development-password-hash',
    saved: false,
    async comparePassword(password) { return password === 'Admin123!'; },
    async save() { this.saved = true; },
  };
  User.findOne = async () => existingAdmin;
  User.find = () => ({ select: async () => [existingAdmin, legacyAdmin] });
  try {
    process.env.NODE_ENV = 'production';
    const updatedAdmin = await seedAdmin({
      name: 'Existing Admin',
      email: 'production-admin@example.com',
      password: 'ProductionAdminE2ETest123!',
    });
    assert.equal(updatedAdmin.password, 'ProductionAdminE2ETest123!');
    assert.equal(updatedAdmin.saved, true, 'Production seeding must save the configured password for an existing admin');
    assert.equal(legacyAdmin.password, 'ProductionAdminE2ETest123!');
    assert.equal(legacyAdmin.saved, true, 'Production seeding must rotate other admins using the public development password');
  } finally {
    User.findOne = originalFindOne;
    User.find = originalFind;
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
}

function testProductionErrorPolicy() {
  const oldEnvironment = process.env.NODE_ENV;
  const oldLogger = console.error;
  let logged = false;
  try {
    console.error = () => { logged = true; };
    for (const environment of ['production', 'staging', undefined]) {
      if (environment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = environment;
      const response = {
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = value; return this; },
      };
      errorHandler(new Error('private database details'), {}, response, () => {});
      assert.equal(response.statusCode, 500);
      assert.deepEqual(response.body, { message: 'Internal server error' });
    }
    assert.equal(logged, true, 'Non-development 500 details must be logged server-side');
  } finally {
    console.error = oldLogger;
    if (oldEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnvironment;
  }
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startTestServer(nodeEnv = 'production', allowMockPayments = '', extraEnv = {}) {
  const port = await freePort();
  const env = {
    ...process.env,
    MONGODB_URI: mongoUri,
    JWT_SECRET: testJwtSecret,
    PORT: String(port),
    NODE_ENV: nodeEnv,
    CLIENT_ORIGIN: 'http://localhost:5180',
    API_RATE_LIMIT: '20',
    API_WRITE_RATE_LIMIT: '5',
    ALLOW_MOCK_PAYMENTS: allowMockPayments,
    ...extraEnv,
  };
  let output = '';
  const child = spawn(process.execPath, ['src/server.js'], { cwd: backendRoot, env });
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  const base = `http://127.0.0.1:${port}/api`;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Test API exited early: ${output}`);
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return { child, base, logs: () => output };
    } catch (error) {
      if (attempt === 49) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`Test API did not start: ${output}`);
}

async function testGoogleOAuthStart() {
  const server = await startTestServer('test', '', {
    GOOGLE_CLIENT_ID: 'test-google-client-id',
    GOOGLE_CLIENT_SECRET: 'test-google-client-secret',
    GOOGLE_CALLBACK_URL: 'http://localhost:5055/api/auth/google/callback',
  });
  try {
    const invalidConsent = await fetch(`${server.base}/auth/google?consent=0&adult=1`, { redirect: 'manual' });
    assert.equal(invalidConsent.status, 400, 'Google auth must enforce the consent gates server-side');
    const invalidRole = await fetch(`${server.base}/auth/google?consent=1&adult=1&role=owner`, { redirect: 'manual' });
    assert.equal(invalidRole.status, 400, 'Google auth must reject unsupported account roles');
    const response = await fetch(
      `${server.base}/auth/google?consent=1&adult=1&returnTo=%2Fcart`,
      { redirect: 'manual' },
    );
    assert.equal(response.status, 302, 'Google auth must start an OAuth redirect');
    const authorization = new URL(response.headers.get('location'));
    assert.equal(authorization.origin, 'https://accounts.google.com');
    assert.equal(authorization.searchParams.get('client_id'), 'test-google-client-id');
    assert.equal(authorization.searchParams.get('redirect_uri'), 'http://localhost:5180/api/auth/google/callback');
    assert.equal(authorization.searchParams.get('prompt'), 'select_account', 'Google sign-in must allow account changes');
    assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256', 'OAuth must use PKCE');
    assert.ok(authorization.searchParams.get('state'), 'OAuth must include a CSRF state value');
    assert.match(response.headers.get('set-cookie') || '', /HttpOnly/i, 'OAuth session cookie must be HttpOnly');
    const invalidState = await fetch(
      `${server.base}/auth/google/callback?code=not-a-real-code&state=invalid`,
      { redirect: 'manual' },
    );
    assert.equal(invalidState.status, 302, 'Passport must reject callbacks without the matching session-bound state');
    assert.equal(invalidState.headers.get('location'), 'http://localhost:5180/login?googleError=1');
    const adminResponse = await fetch(
      `${server.base}/auth/google?consent=1&adult=1&role=admin&returnTo=%2Fadmin`,
      { redirect: 'manual' },
    );
    assert.equal(adminResponse.status, 302, 'Google auth must start for administrator accounts');
    const adminCookie = adminResponse.headers.get('set-cookie')?.match(/ims\.oauth\.sid=[^;]+/)?.[0];
    assert.ok(adminCookie, 'Administrator Google sign-in must establish an OAuth session');
    const invalidAdminState = await fetch(
      `${server.base}/auth/google/callback?code=not-a-real-code&state=invalid`,
      { redirect: 'manual', headers: { cookie: adminCookie } },
    );
    assert.equal(invalidAdminState.status, 302, 'Passport must reject invalid administrator OAuth state');
    assert.equal(invalidAdminState.headers.get('location'), 'http://localhost:5180/admin/login?googleError=1');
    await expectStatus('/auth/google/exchange', 403, {
      base: server.base,
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: {},
    });
    await expectStatus('/auth/google/exchange', 401, {
      base: server.base,
      method: 'POST',
      headers: { Origin: 'http://localhost:5180' },
      body: {},
    });
  } finally {
    await stopServer(server.child);
  }
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    once(child, 'exit'),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function testExpressEntryConnectsToDatabase() {
  const port = await freePort();
  const uploadDirectory = path.join(os.tmpdir(), `ims-vercel-entry-${port}`, 'uploads');
  const child = spawn(
    process.execPath,
    ['-e', "require('./src/app').listen(Number(process.env.PORT))"],
    {
      cwd: backendRoot,
      env: {
        ...process.env,
        MONGODB_URI: mongoUri,
        JWT_SECRET: testJwtSecret,
        NODE_ENV: 'test',
        PORT: String(port),
        UPLOAD_DIR: uploadDirectory,
        CLIENT_ORIGIN: 'http://localhost:5180',
      },
    },
  );
  const base = `http://127.0.0.1:${port}/api`;

  try {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (child.exitCode !== null) throw new Error('Express entrypoint exited before becoming ready');
      try {
        const health = await fetch(`${base}/health`);
        if (health.ok) break;
      } catch (error) {
        if (attempt === 49) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    const categories = await fetch(`${base}/public/categories`);
    assert.equal(categories.status, 200, 'Vercel Express entrypoint must connect to MongoDB before handling data routes');
  } finally {
    await stopServer(child);
    fs.rmSync(path.dirname(uploadDirectory), { recursive: true, force: true });
  }
}

async function run() {
  testStartupAndConfig();
  testProductionVerificationDefault();
  testSuperAdminAuthorizationAndPrivacy();
  await testProtectedTokensRequireVersion();
  await testGooglePassportConfiguration();
  await testGoogleAccountRules();
  await testGoogleAdminAccess();
  await testFirebasePhoneTokenVerification();
  await testFirebaseLoginIdentityBinding();
  await testAdminInvitationLifecycle();
  await testInventoryReliability();
  await testProductionAdminPasswordRotation();
  testProductionErrorPolicy();
  await testExpressEntryConnectsToDatabase();
  await testGoogleOAuthStart();
  assert.notEqual(getDemoPassword({}), getDemoPassword({}), 'Seed-generated demo passwords must be random');
  assert.equal(getDemoPassword({ SEED_DEMO_PASSWORD: 'ConfiguredDemo123!' }), 'ConfiguredDemo123!');
  assert.ok(escapeCsvCell('\t=1+1').startsWith('"\'\t'), 'CSV export must neutralize a leading tab');
  assert.ok(escapeCsvCell('\r=1+1').startsWith('"\'\r'), 'CSV export must neutralize a leading carriage return');

  await expectOk('/health');
  await expectStatus('/orders', 401);
  await expectStatus('/orders', 401, { method: 'POST', body: { items: [], paymentMethod: 'cod' } });
  await expectStatus('/inventory', 401);
  const admin = await login(process.env.SEED_ADMIN_EMAIL || 'admin@example.com', process.env.SEED_ADMIN_PASSWORD || 'Admin123!', 'admin');
  if (admin.user.isSuperAdmin) await expectOk('/admin/access', { token: admin.token });
  else await expectStatus('/admin/access', 403, { token: admin.token });
  const adminResetCheck = await expectOk('/auth/password-reset/check', {
    method: 'POST',
    body: { email: admin.user.email, role: 'admin' },
  });
  const missingAdminRecovery = await expectOk('/auth/password-reset/check', {
    method: 'POST',
    body: { email: `missing-admin-${Date.now()}@example.com`, role: 'admin' },
  });
  assert.deepEqual(missingAdminRecovery, adminResetCheck, 'Password reset checks must not enumerate admin accounts');
  const originalSettings = (await expectOk('/settings', { token: admin.token })).data;
  const testedCompany = `${originalSettings.companyName || 'NK Gupta Stores'} E2E`;
  const testedHours = `${originalSettings.businessHours || 'Sunday-Friday, 09:00-18:00'} E2E`;
  const testedNotifications = { ...(originalSettings.notifications || {}), lowStock: !(originalSettings.notifications?.lowStock ?? true) };
  const testedCurrencyRates = { NPR: 1, INR: 0.61, USD: 0.0069, updatedAt: new Date().toISOString() };
  await expectOk('/settings', { token: admin.token, method: 'PUT', body: { companyName: testedCompany, businessHours: testedHours, notifications: testedNotifications, currencyRates: testedCurrencyRates } });
  const savedSettings = (await expectOk('/settings', { token: admin.token })).data;
  assert.equal(savedSettings.companyName, testedCompany);
  assert.equal(savedSettings.businessHours, testedHours);
  assert.equal(savedSettings.notifications.lowStock, testedNotifications.lowStock);
  assert.equal(savedSettings.currencyRates.INR, testedCurrencyRates.INR, 'Admin currency rates must persist');
  assert.equal(savedSettings.currencyRates.USD, testedCurrencyRates.USD);
  await expectOk('/settings', {
    token: admin.token,
    method: 'PUT',
    body: {
      companyName: originalSettings.companyName || 'NK Gupta Stores',
      businessHours: originalSettings.businessHours || 'Sunday-Friday, 09:00-18:00',
      notifications: originalSettings.notifications || { lowStock: true, newOrders: true, payments: true },
      currencyRates: { INR: originalSettings.currencyRates?.INR || 0.625, USD: originalSettings.currencyRates?.USD || 0.0071 },
    },
  });

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-${suffix}@example.com`;
  const customerPhone = `+977 98${String(Date.now()).slice(-8)}`;
  const customerPassword = 'CustomerE2E123!';
  const registered = await expectOk('/auth/register', {
    method: 'POST',
    body: {
      name: 'Sita Gurung',
      email,
      password: customerPassword,
      phone: customerPhone,
    },
  });
  assert.equal(Object.hasOwn(registered.data, 'password'), false);
  assert.equal(registered.data.phoneVerified, false, 'A submitted phone number must remain unverified until Firebase confirms it');
  assert.equal(registered.data.emailVerified, false, 'Email registration must remain unverified until Firebase confirms it');
  const accessRequest = await expectOk('/account/admin-access-request', {
    token: registered.token,
    method: 'POST',
    body: { reason: 'I need access to manage store inventory and customer orders.' },
  });
  assert.equal(accessRequest.data.status, 'pending');
  const duplicateAccessRequest = await expectOk('/account/admin-access-request', {
    token: registered.token,
    method: 'POST',
    body: { reason: 'I need access to manage store inventory and customer orders.' },
  });
  assert.equal(duplicateAccessRequest.data.alreadyPending, true, 'Repeated admin-access submissions must be idempotent');
  const privateAccount = await expectOk('/auth/me', { token: registered.token });
  assert.equal(Object.hasOwn(privateAccount.data, 'adminAccess'), false, 'Customers must not read private review details');
  await expectStatus('/admin/access', 403, { token: registered.token });
  if (admin.user.isSuperAdmin) {
    const pendingAccess = await expectOk('/admin/access', { token: admin.token });
    const requestRecord = pendingAccess.data.requests.find((item) => item.email === email);
    assert.ok(requestRecord, 'Super administrators must see pending access requests');
    await expectStatus(`/admin/access/requests/${registered.data._id}`, 409, {
      token: admin.token,
      method: 'PATCH',
      body: { action: 'approve' },
    });
    const rejectedAccess = await expectOk(`/admin/access/requests/${registered.data._id}`, {
      token: admin.token,
      method: 'PATCH',
      body: { action: 'reject', reviewNote: 'Test request rejected.' },
    });
    assert.equal(rejectedAccess.data.status, 'rejected');
    const privateReviewedAccount = await expectOk('/auth/me', { token: registered.token });
    assert.equal(Object.hasOwn(privateReviewedAccount.data, 'adminAccess'), false, 'Reviewed users must not see the reviewer identity or notes');
    const accessActivity = await expectOk('/admin/access', { token: admin.token });
    assert.ok(accessActivity.data.activity.some((item) => item.action === 'Administrator access rejected'));
    assert.ok(accessActivity.data.activity.every((item) => !/^(POST|PUT|PATCH|DELETE)\s/.test(item.action)), 'Administrator access history must not contain raw HTTP request logs');

    const applicantEmail = `approved-${suffix}@example.com`;
    const approvedApplicant = await expectOk('/auth/register', {
      method: 'POST',
      body: { name: 'Approved Admin E2E', email: applicantEmail, password: customerPassword, phone: '+977 9800000000' },
    });
    await expectOk('/account/admin-access-request', {
      token: approvedApplicant.token,
      method: 'POST',
      body: { reason: 'I need access to manage products and fulfill store orders.' },
    });
    await mongoose.connect(mongoUri);
    try {
      await User.updateOne({ _id: approvedApplicant.data._id }, { $set: { emailVerified: true, emailVerifiedAt: new Date() } });
    } finally {
      await mongoose.disconnect();
    }
    const approvedResult = await expectOk(`/admin/access/requests/${approvedApplicant.data._id}`, {
      token: admin.token,
      method: 'PATCH',
      body: { action: 'approve' },
    });
    assert.equal(approvedResult.data.role, 'admin');
    await expectStatus('/auth/me', 401, { token: approvedApplicant.token });
    const approvedAdmin = await login(applicantEmail, customerPassword, 'admin');
    assert.equal(approvedAdmin.user.isSuperAdmin, false);
    assert.equal(Object.hasOwn(approvedAdmin.user, 'adminAccess'), false, 'Approved administrators must not see approval details');
    await expectStatus('/admin/access', 403, { token: approvedAdmin.token });
    const revokedResult = await expectOk(`/admin/access/admins/${approvedApplicant.data._id}/revoke`, {
      token: admin.token,
      method: 'PATCH',
    });
    assert.equal(revokedResult.data.role, 'customer');
    await expectStatus('/auth/me', 401, { token: approvedAdmin.token });
    const restoredCustomer = await login(applicantEmail, customerPassword, 'customer');
    assert.equal(restoredCustomer.user.role, 'customer', 'Removing admin access must retain customer access');
    const finalAccessActivity = await expectOk('/admin/access', { token: admin.token });
    assert.ok(finalAccessActivity.data.activity.some((item) => item.action === 'Administrator access approved'));
    assert.ok(finalAccessActivity.data.activity.some((item) => item.action === 'Administrator access revoked'));
  }
  const customerPhoneCheck = await request('/auth/admin/phone-check', {
    method: 'POST',
    body: { phone: customerPhone },
  });
  assert.equal(customerPhoneCheck.response.status, 403);
  assert.match(customerPhoneCheck.data.message, /belongs to a customer account/i);
  const customerResetCheck = await expectOk('/auth/password-reset/check', { method: 'POST', body: { email, role: 'customer' } });
  const missingCustomerCheck = await expectOk('/auth/password-reset/check', {
    method: 'POST',
    body: { email: `missing-customer-${suffix}@example.com`, role: 'customer' },
  });
  assert.deepEqual(missingCustomerCheck, customerResetCheck, 'Password reset checks must not enumerate customer accounts');
  await expectStatus('/auth/phone/verify', 401, { method: 'POST', body: { firebaseIdToken: 'invalid' } });
  await expectStatus('/auth/email/verify', 401, { method: 'POST', body: { firebaseIdToken: 'invalid' } });
  await expectStatus('/auth/firebase/login', 400, { method: 'POST', body: {} });
  await expectStatus('/auth/admin/phone-login', 400, { method: 'POST', body: {} });
  await expectStatus('/auth/firebase/login', 400, {
    method: 'POST',
    body: { firebaseIdToken: 'invalid', role: 'customer' },
  });
  await expectStatus('/auth/firebase/login', 400, {
    method: 'POST',
    body: { firebaseIdToken: 'invalid', password: customerPassword, role: 'owner' },
  });
  const invalidFirebaseVerification = await request('/auth/phone/verify', {
    method: 'POST',
    token: registered.token,
    body: { firebaseIdToken: 'invalid' },
  });
  assert.ok([400, 503].includes(invalidFirebaseVerification.response.status), 'Invalid Firebase credentials must not clear the app session');
  const invalidFirebaseEmailVerification = await request('/auth/email/verify', {
    method: 'POST',
    token: registered.token,
    body: { firebaseIdToken: 'invalid' },
  });
  assert.ok([400, 503].includes(invalidFirebaseEmailVerification.response.status), 'Invalid Firebase email credentials must not clear the app session');
  await expectOk('/auth/me', { token: registered.token });
  await expectStatus('/auth/register', 400, {
    method: 'POST',
    body: { name: 'Address Field', email: `address-field-${suffix}@example.com`, password: customerPassword, phone: '+977 9800000012', address: 'Pokhara' },
  });
  const customer = await login(email, customerPassword, 'customer');
  const wrongRoleCustomerLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: process.env.SEED_ADMIN_EMAIL || 'admin@example.com', password: process.env.SEED_ADMIN_PASSWORD || 'Admin123!' },
  });
  const wrongRoleAdminLogin = await request('/auth/admin/login', {
    method: 'POST',
    body: { email, password: customerPassword },
  });
  assert.equal(wrongRoleCustomerLogin.response.status, 401);
  assert.equal(wrongRoleAdminLogin.response.status, 401);
  assert.equal(wrongRoleCustomerLogin.data.message, wrongRoleAdminLogin.data.message, 'Role-specific login failures must remain generic');
  await expectStatus('/account/profile', 401);
  await expectStatus('/admin/messages', 401);
  await expectStatus('/admin/messages/unread-count', 401);
  const expiredToken = jwt.sign({ sub: customer.user._id }, testJwtSecret, { algorithm: 'HS256', expiresIn: -1 });
  await expectStatus('/auth/me', 401, { token: expiredToken });
  await expectStatus('/auth/login', 400, {
    method: 'POST',
    body: { email: { $ne: null }, password: customerPassword },
  });
  await expectStatus('/auth/register', 400, {
    method: 'POST',
    body: { name: 'Role Escalation Attempt', email: `role-escalation-${suffix}@example.com`, password: customerPassword, role: 'admin' },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: { $ne: null }, quantity: 1 }], paymentMethod: 'cod' },
  });
  await expectOk('/auth/me', {
    token: customer.token,
    method: 'PATCH',
    body: { role: 'admin', isActive: false, passwordChangedAt: '2099-01-01' },
  });
  const protectedProfile = await expectOk('/auth/me', { token: customer.token });
  assert.equal(protectedProfile.data.role, 'customer', 'Profile updates must not permit role assignment');
  assert.equal(protectedProfile.data.isActive, true, 'Profile updates must not deactivate an account');
  await expectStatus('/auth/me', 400, {
    token: customer.token,
    method: 'PATCH',
    body: { phone: '+977 9800000098' },
  });
  const duplicateRegistration = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Duplicate User', email, password: customerPassword, phone: '+977 9800000011' },
  });
  assert.equal(duplicateRegistration.response.status, 409, 'Duplicate registration must remain a conflict');
  const unknownLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: `missing-${suffix}@example.com`, password: customerPassword },
  });
  const wrongPasswordLogin = await request('/auth/login', {
    method: 'POST',
    body: { email, password: 'DefinitelyWrong123!' },
  });
  assert.equal(unknownLogin.response.status, 401);
  assert.match(unknownLogin.data.message, /email address is not registered/i);
  assert.equal(wrongPasswordLogin.data.message, 'Invalid email or password', 'Wrong-password failures must remain generic');
  const unknownPhoneCheck = await request('/auth/admin/phone-check', {
    method: 'POST',
    body: { phone: `+977 98${String(Date.now()).slice(-8)}` },
  });
  assert.equal(unknownPhoneCheck.response.status, 404);
  assert.match(unknownPhoneCheck.data.message, /phone number isn't registered/i);
  const alteredHeader = Buffer.from(JSON.stringify({ alg: 'HS384', typ: 'JWT' })).toString('base64url');
  const wrongAlgorithmToken = `${alteredHeader}.${customer.token.split('.')[1]}.${customer.token.split('.')[2]}`;
  assert.equal((await request('/auth/me', { token: wrongAlgorithmToken })).response.status, 401, 'JWT verification must reject non-HS256 algorithms');
  assert.equal(JSON.parse(Buffer.from(customer.token.split('.')[0], 'base64url')).alg, 'HS256');

  const catalogue = await expectOk('/products?limit=100', { token: admin.token });
  const isE2eVariantFixture = (item) =>
    /^E2E Variant Cookware \d+-/.test(item.name || '') && item.tags?.includes('e2e');
  const staleVariantProducts = catalogue.data.filter((item) => isE2eVariantFixture(item) && item.isActive);
  for (const item of staleVariantProducts) {
    await expectOk(`/products/${item._id}`, { token: admin.token, method: 'DELETE' });
  }
  catalogue.data = catalogue.data.filter((item) => !isE2eVariantFixture(item));
  assert.ok(catalogue.data.length >= 30, 'Demo seed must provide at least 30 products');
  const demoProductCatalog = catalogue.data.filter((item) => !item.sku.startsWith('E2E-'));
  assert.ok(demoProductCatalog.every((item) => item.specs && item.tags?.length && item.imageUrl), 'Seeded products must include specifications, tags, and original placeholder images');
  const product = catalogue.data.find((item) => item.isActive && !item.variants?.length);
  assert.ok(product, 'Seed must include an active product');
  const seededCategories = await expectOk('/categories?limit=100', { token: admin.token });
  assert.equal(seededCategories.data.length, 6, 'Seed must include six categories');
  const seededCampaigns = await expectOk('/campaigns', { token: admin.token });
  for (const title of ['Pokhara Kitchen Week', 'New Season Stock-up', 'Last Month Kitchen Deals']) {
    assert.ok(seededCampaigns.data.some((campaign) => campaign.title === title), `Seed must include the ${title} campaign`);
  }
  const campaignDates = Object.fromEntries(seededCampaigns.data.map((campaign) => [campaign.title, campaign]));
  const seedNow = Date.now();
  assert.ok(new Date(campaignDates['Pokhara Kitchen Week'].startsAt) <= seedNow && new Date(campaignDates['Pokhara Kitchen Week'].endsAt) > seedNow);
  assert.ok(new Date(campaignDates['New Season Stock-up'].startsAt) > seedNow);
  assert.ok(new Date(campaignDates['Last Month Kitchen Deals'].endsAt) < seedNow);
  const seededCustomers = await expectOk('/customers?limit=100', { token: admin.token });
  assert.ok(['aarav.gurung@example.com', 'sanjita.thapa@example.com', 'bimal.karki@example.com', 'rojina.adhikari@example.com', 'dipesh.poudel@example.com', 'nisha.shrestha@example.com', 'kiran.lama@example.com', 'pabitra.rai@example.com'].every((email) => seededCustomers.data.some((item) => item.email === email)), 'Seed must include all eight demo customer accounts');
  const seededOrders = await expectOk('/orders?limit=100&search=SEED-', { token: admin.token });
  const demoOrders = seededOrders.data.filter((item) => /^SEED-\d{4}$/.test(item.orderNumber || ''));
  assert.equal(demoOrders.length, 15, 'Seed must provide 15 repeatable demo orders');
  assert.ok(new Set(demoOrders.map((item) => item.status)).size >= 5, 'Demo orders must cover multiple lifecycle states');
  const demoOrderDetails = await Promise.all(demoOrders.map((item) => expectOk(`/orders/${item._id}`, { token: admin.token })));
  assert.ok(demoOrderDetails.every(({ data }) => data.payment && data.delivery), 'Every demo order must have a payment and delivery record');
  const seededFeedback = await expectOk('/feedback?limit=100', { token: admin.token });
  assert.ok(seededFeedback.data.filter((item) => item.comment === 'Good quality kitchenware and helpful delivery in Pokhara.').length >= 2, 'Seed must include sample product feedback');
  const seededMessages = await expectOk('/admin/messages', { token: admin.token });
  assert.ok(seededMessages.data.length >= 3, 'Seed must create sample customer conversations');
  assert.ok((await expectOk('/admin/returns?limit=100', { token: admin.token })).data.length >= 1, 'Seed must create a sample return request');
  assert.ok((await expectOk('/admin/product-requests?limit=100', { token: admin.token })).data.length >= 1, 'Seed must create sample product requests');
  const otherBrandProduct = catalogue.data.find((item) => item.isActive && item.brand !== product.brand && !item.variants?.length);
  assert.ok(otherBrandProduct, 'Seed must include products from both brands');
  const startingStocks = [
    { productId: product._id, quantity: product.stock },
    { productId: otherBrandProduct._id, quantity: otherBrandProduct.stock },
  ];
  for (const stock of startingStocks) {
    if (stock.quantity < 100) {
      await expectOk('/inventory/update-stock', {
        token: admin.token,
        method: 'POST',
        body: { productId: stock.productId, type: 'set', quantity: 100, reason: 'adjustment', notes: 'E2E test stock setup' },
      });
    }
  }
  const customerProducts = await expectOk('/products?limit=100', { token: customer.token });
  assert.ok(customerProducts.data.length);
  assert.equal(Object.hasOwn(customerProducts.data[0], 'costPrice'), false, 'Customer product lists must hide cost price');
  assert.equal(Object.hasOwn(customerProducts.data[0], 'stock'), false, 'Customer product lists must hide exact stock');
  assert.ok(customerProducts.data[0].stockLabel, 'Customer product lists should expose coarse stock label');
  const customerProduct = (await expectOk(`/products/${product._id}`, { token: customer.token })).data;
  assert.equal(Object.hasOwn(customerProduct, 'costPrice'), false);
  assert.equal(Object.hasOwn(customerProduct, 'stock'), false, 'Customer product detail must hide exact stock');
  const guestProducts = await expectOk(`/public/products?brand=${encodeURIComponent(product.brand)}&sort=name`);
  assert.ok(guestProducts.data.length, 'Public catalog filters must accept product query parameters');
  assert.equal(Object.hasOwn(guestProducts.data[0], 'costPrice'), false);
  assert.equal(Object.hasOwn(guestProducts.data[0], 'stock'), false, 'Public product data must not expose exact inventory');
  assert.ok(Number.isFinite(guestProducts.data[0].sellingPrice), 'Public product data must expose selling prices');
  assert.ok(guestProducts.data[0].specs && guestProducts.data[0].tags?.length, 'Guests must be able to see public product details');
  const fullGuestCatalog = await expectOk('/public/products?limit=100');
  assert.ok(fullGuestCatalog.data.length >= 30, 'Guests must be able to browse the full demo catalog');
  assert.equal(fullGuestCatalog.limitReached, false);
  await expectStatus('/public/products?sort=price-asc', 400);
  const variantProduct = (await expectOk('/products', {
    token: admin.token,
    method: 'POST',
    body: {
      name: `E2E Variant Cookware ${suffix}`,
      sku: `E2E-VARIANT-${suffix}`.slice(0, 64),
      category: seededCategories.data[0]._id,
      brand: 'NK Gold',
      imageUrl: '/demo-images/cookware.svg',
      tags: ['e2e'],
      status: 'active',
      variants: [
        { sku: `E2E-OPT-A-${suffix}`.slice(0, 64), label: '26 cm', attributes: { size: '26 cm' }, price: 250, costPrice: 140, stock: 3, lowStockLevel: 1 },
        { sku: `E2E-OPT-B-${suffix}`.slice(0, 64), label: '30 cm', attributes: { size: '30 cm' }, price: 320, costPrice: 180, stock: 1, lowStockLevel: 1 },
      ],
    },
  })).data;
  assert.equal(variantProduct.variants.length, 2, 'Product API must persist variants');
  await expectStatus('/products', 400, {
    token: admin.token,
    method: 'POST',
    body: {
      name: 'Invalid variant product',
      sku: `E2E-INVALID-${suffix}`.slice(0, 64),
      category: seededCategories.data[0]._id,
      brand: 'NK Gold',
      variants: Array.from({ length: 31 }, (_, index) => ({
        sku: `E2E-TOO-MANY-${suffix}-${index}`.slice(0, 64), label: `Option ${index}`, price: 1, costPrice: 1,
      })),
    },
  });
  const adminVariantProduct = (await expectOk(`/products/${variantProduct._id}`, { token: admin.token })).data;
  assert.equal(adminVariantProduct.variants[0].costPrice, 140, 'Admins can see variant cost prices');
  const customerVariantProduct = (await expectOk(`/products/${variantProduct._id}`, { token: customer.token })).data;
  assert.equal(customerVariantProduct.variants[0].price, 250, 'Customer product GET must expose variant price');
  assert.equal(Object.hasOwn(customerVariantProduct.variants[0], 'costPrice'), false, 'Customers must not see variant cost');
  assert.equal(Object.hasOwn(customerVariantProduct.variants[0], 'stock'), false, 'Customers must not see exact variant stock');
  const editedVariantProduct = (await expectOk(`/products/${variantProduct._id}`, {
    token: admin.token,
    method: 'PUT',
    body: {
      name: variantProduct.name,
      sku: variantProduct.sku,
      category: seededCategories.data[0]._id,
      brand: 'NK Gold',
      specs: { compatibility: { gas: true, induction: false }, packContents: ['Pan'] },
      variants: adminVariantProduct.variants.map(({ _id, sku, label, attributes, price, costPrice, stock, lowStockLevel }) => ({
        _id, sku, label, attributes, price, costPrice, stock, lowStockLevel,
      })),
    },
  })).data;
  assert.equal(String(editedVariantProduct.variants[0]._id), String(adminVariantProduct.variants[0]._id), 'Product edits must preserve variant IDs');
  const inStockProducts = await expectOk('/products?stockStatus=in-stock&limit=100', { token: admin.token });
  assert.ok(inStockProducts.data.some((item) => String(item._id) === String(variantProduct._id)), 'stockStatus=in-stock must include in-stock variant products');
  await expectOk(`/customers/${customer.user._id}`, {
    token: admin.token,
    method: 'PUT',
    body: { _id: customer.user._id, name: customer.user.name, orderCount: 0, totalSpent: 0 },
  });
  const publicVariantProduct = (await expectOk(`/public/products/${variantProduct._id}`)).data;
  assert.equal(publicVariantProduct.variants[0].price, 250, 'Guests must see current variant prices');
  assert.equal(publicVariantProduct.sellingPrice, 250, 'Guests must see the product price');
  assert.equal(Object.hasOwn(publicVariantProduct.variants[0], 'costPrice'), false, 'Guests must not see variant cost');
  assert.equal(Object.hasOwn(publicVariantProduct.variants[0], 'stock'), false, 'Guests must not see exact variant stock');
  assert.deepEqual(publicVariantProduct.variants[0].attributes, { size: '26 cm', capacity: '', colour: '', finish: '' });
  const firstVariant = variantProduct.variants[0];
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: variantProduct._id, variantId: variantProduct._id, quantity: 1 }] },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: variantProduct._id, variantId: firstVariant._id, quantity: 1, unitPrice: 1 }] },
  });
  const variantOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: variantProduct._id, variantId: firstVariant._id, quantity: 2 }] },
  })).data;
  assert.equal(variantOrder.items[0].variantId, firstVariant._id, 'Order snapshots must retain the selected variant');
  assert.equal(variantOrder.items[0].unitPrice, 250, 'The server must use the current variant price, not client prices');
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: variantProduct._id, variantId: firstVariant._id, quantity: 51 }] },
  });
  let updatedVariantProduct = (await expectOk(`/products/${variantProduct._id}`, { token: admin.token })).data;
  assert.equal(updatedVariantProduct.variants[0].stock, 1, 'Orders must atomically deduct stock from the selected variant');
  await expectOk(`/orders/${variantOrder._id}/cancel`, { token: customer.token, method: 'POST' });
  updatedVariantProduct = (await expectOk(`/products/${variantProduct._id}`, { token: admin.token })).data;
  assert.equal(updatedVariantProduct.variants[0].stock, 3, 'Order cancellation must restore stock to the selected variant');
  const variantMovements = await expectOk(`/inventory/movements?product=${variantProduct._id}`, { token: admin.token });
  assert.ok(variantMovements.data.some((movement) => String(movement.variantId) === String(firstVariant._id)), 'Inventory movements must identify the variant');
  await expectOk(`/products/${variantProduct._id}`, { token: admin.token, method: 'DELETE' });
  await expectStatus(`/public/products/${variantProduct._id}`, 404);
  const originalAdvertisedProducts = originalSettings.advertisedProducts?.length
    ? originalSettings.advertisedProducts.map(String)
    : originalSettings.advertisedProduct ? [String(originalSettings.advertisedProduct)] : [];
  const originalSponsoredAds = (originalSettings.sponsoredAds || []).map(({ title, description, imageUrl, linkUrl }) => ({
    title, description, imageUrl, linkUrl,
  }));
  const publicStoreSettings = await expectOk('/public/currency');
  assert.equal(publicStoreSettings.companyName, originalSettings.companyName || 'NK Gupta Stores', 'Public storefront settings must expose the store name for the navbar');
  assert.equal(publicStoreSettings.supportPhone, originalSettings.phone || '', 'Public storefront settings must expose the support contact number');
  assert.equal(publicStoreSettings.businessHours, originalSettings.businessHours || '', 'Public storefront settings must expose support hours');
  const seededAdvertisements = publicStoreSettings.advertisements;
  assert.deepEqual(seededAdvertisements.map((item) => item.sku), ['NKG-CK-001', 'NKG-GS-001', 'AF-CK-001', 'AF-GS-001'], 'Seed must feature products from both brands');
  const testAdvertisements = catalogue.data.filter((item) => item.isActive).slice(0, 2);
  assert.equal(testAdvertisements.length, 2, 'Seed must include multiple active products to advertise');
  const testAdvertisementIds = testAdvertisements.map((item) => String(item._id));
  await expectStatus('/settings', 401, { method: 'PUT', body: { advertisedProducts: testAdvertisementIds } });
  await expectStatus('/settings', 400, { token: admin.token, method: 'PUT', body: { advertisedProducts: ['invalid-product-id'] } });
  try {
    await expectOk('/settings', { token: admin.token, method: 'PUT', body: { advertisedProducts: testAdvertisementIds } });
    const advertisements = (await expectOk('/public/currency')).advertisements;
    assert.deepEqual(advertisements.map((item) => item.id), testAdvertisementIds, 'Public storefront settings must expose each admin-selected advertised product in order');
    assert.equal(advertisements[0].name, testAdvertisements[0].name);
    assert.equal(Object.hasOwn(advertisements[0], 'costPrice'), false, 'Public advertisements must not expose product cost');
    assert.equal(Object.hasOwn(advertisements[0], 'stock'), false, 'Public advertisements must not expose exact inventory');
    await expectOk('/settings', { token: admin.token, method: 'PUT', body: { advertisedProducts: [] } });
    assert.equal((await expectOk('/public/currency')).advertisements.length, 0, 'Clearing the ad setting must hide the storefront advertisements');
    await expectStatus('/settings', 401, {
      method: 'PUT',
      body: { sponsoredAds: [{ title: 'Public ad', imageUrl: '/uploads/public.jpg' }] },
    });
    await expectStatus('/settings', 400, {
      token: admin.token,
      method: 'PUT',
      body: { sponsoredAds: [{ title: 'Unsafe ad', imageUrl: '/uploads/safe.jpg', linkUrl: 'javascript:alert(1)' }] },
    });
    const sponsoredAd = {
      title: 'Demo sponsored cookware',
      description: 'Original artwork from the demo store.',
      imageUrl: '/demo-images/cookware.svg',
      linkUrl: '/products?category=cookware',
    };
    await expectOk('/settings', { token: admin.token, method: 'PUT', body: { sponsoredAds: [sponsoredAd] } });
    const publicSponsoredAds = (await expectOk('/public/currency')).sponsoredAds;
    assert.equal(publicSponsoredAds.length, 1, 'Public currency settings must expose configured sponsored image ads');
    assert.equal(publicSponsoredAds[0].title, sponsoredAd.title);
    assert.equal(publicSponsoredAds[0].imageUrl, sponsoredAd.imageUrl);
    assert.equal(publicSponsoredAds[0].linkUrl, sponsoredAd.linkUrl);
    assert.equal(Object.hasOwn(publicSponsoredAds[0], '_id'), false, 'Public sponsored ads must expose only safe display fields');
    await expectOk('/settings', { token: admin.token, method: 'PUT', body: { sponsoredAds: [] } });
    assert.equal((await expectOk('/public/currency')).sponsoredAds.length, 0, 'Clearing sponsored ads must hide them from the storefront');
  } finally {
    await expectOk('/settings', {
      token: admin.token,
      method: 'PUT',
      body: { advertisedProducts: originalAdvertisedProducts, sponsoredAds: originalSponsoredAds },
    });
  }
  await expectOk('/public/categories');
  await expectOk('/public/brands');
  await expectOk('/public/new?search=gold');
  await expectStatus('/public/products/not-an-object-id', 404);
  await expectStatus('/account/profile', 403, { token: admin.token });
  await expectStatus('/admin/messages', 403, { token: customer.token });
  await expectStatus('/admin/messages/unread-count', 403, { token: customer.token });

  const address = (await expectOk('/account/addresses', {
    token: customer.token,
    method: 'POST',
    body: { label: 'Warehouse', street: 'Lakeside Road', city: 'Pokhara', country: 'Nepal' },
  })).data;
  assert.equal(address.isDefault, true, 'First customer address should become the default');
  await expectOk(`/account/addresses/${address._id}`, {
    token: customer.token,
    method: 'PATCH',
    body: { street: 'New Road, Pokhara' },
  });
  await expectStatus(`/account/addresses/${address._id}`, 403, { token: admin.token, method: 'DELETE' });
  await expectOk(`/account/addresses/${address._id}`, { token: customer.token, method: 'DELETE' });
  await expectOk('/account/wishlist', { token: customer.token, method: 'POST', body: { productId: product._id } });
  const wishlist = await expectOk('/account/wishlist', { token: customer.token });
  assert.ok(wishlist.data.some((item) => String(item._id) === String(product._id)));
  await expectOk(`/account/wishlist/${product._id}`, { token: customer.token, method: 'DELETE' });
  await expectOk(`/account/recently-viewed/${product._id}`, { token: customer.token, method: 'POST' });
  const recentlyViewed = await expectOk('/account/recently-viewed', { token: customer.token });
  assert.ok(recentlyViewed.data.some((item) => String(item._id) === String(product._id)));
  await expectOk('/account/settings/currency', { token: customer.token, method: 'PUT', body: { currencyPreference: 'INR' } });
  assert.equal((await expectOk('/account/profile', { token: customer.token })).data.currencyPreference, 'INR');
  await expectOk('/account/settings/currency', { token: customer.token, method: 'PUT', body: { currencyPreference: 'NPR' } });
  const existingThread = (await expectOk('/account/messages', { token: customer.token })).data;
  await expectOk(`/admin/messages/${existingThread._id}/read`, { token: admin.token, method: 'POST' });
  const unreadBeforeCustomerMessage = (await expectOk('/admin/messages/unread-count', { token: admin.token })).unreadCount;
  const message = (await expectOk('/account/messages', {
    token: customer.token,
    method: 'POST',
    body: { body: 'Please confirm product availability.', productId: product._id },
  })).data;
  assert.equal(String(message.messages.at(-1).product._id), String(product._id), 'Customer messages should retain a shared product');
  const thread = (await expectOk('/admin/messages', { token: admin.token })).data.find((item) => String(item._id) === String(message._id));
  assert.ok(thread, 'Admins should be able to view customer conversations');
  assert.equal(thread.customer.email, customer.user.email, 'Admin conversations should include customer contact details');
  assert.equal(String(thread.messages.at(-1).product._id), String(product._id), 'Admins should be able to view customer-shared products');
  assert.equal((await expectOk('/admin/messages/unread-count', { token: admin.token })).unreadCount, unreadBeforeCustomerMessage + 1, 'A new customer message should increase the unread conversation count');
  await expectOk(`/admin/messages/${message._id}/read`, { token: admin.token, method: 'POST' });
  assert.equal((await expectOk('/admin/messages/unread-count', { token: admin.token })).unreadCount, unreadBeforeCustomerMessage, 'Opening a conversation should clear its unread indicator');
  await expectOk(`/admin/messages/${message._id}/reply`, { token: admin.token, method: 'POST', body: { body: 'We will confirm shortly.', productId: product._id } });
  assert.equal((await expectOk('/admin/messages/unread-count', { token: admin.token })).unreadCount, unreadBeforeCustomerMessage, 'An admin reply should keep the conversation read');
  const customerThread = (await expectOk('/account/messages', { token: customer.token })).data;
  assert.equal(customerThread.messages.at(-1).role, 'admin');
  assert.equal(String(customerThread.messages.at(-1).product._id), String(product._id), 'Customer messages should show admin-shared products');
  for (let messageIndex = 0; messageIndex <= 100; messageIndex += 1) {
    await expectOk('/account/messages', {
      token: customer.token,
      method: 'POST',
      body: { body: `cap-${messageIndex}` },
    });
  }
  const boundedThread = (await expectOk('/account/messages', { token: customer.token })).data;
  assert.equal(boundedThread.messages.length, 100, 'Conversation history must remain bounded');
  assert.equal(boundedThread.messages[0].body, 'cap-1', 'Only the most recent messages should be retained');
  assert.equal(boundedThread.messages.at(-1).body, 'cap-100');
  const secondEmail = `e2e-second-${suffix}@example.com`;
  const secondRegistered = await expectOk('/auth/register', {
    method: 'POST',
    body: { name: 'Hari Thapa', email: secondEmail, password: customerPassword },
  });
  assert.equal(secondRegistered.data.phone, '');
  assert.equal(secondRegistered.data.phoneVerified, false);
  const secondCustomer = await login(secondEmail, customerPassword, 'customer');
  assert.notEqual(String(secondRegistered.data._id), String(customer.user._id));
  assert.equal((await expectOk('/account/addresses', { token: secondCustomer.token })).data.length, 0, 'Customer addresses must be isolated by owner');
  assert.equal((await expectOk('/account/wishlist', { token: secondCustomer.token })).data.length, 0, 'Customer wishlists must be isolated by owner');
  const messageNotice = (await expectOk('/account/notifications', { token: customer.token })).data.find((item) => item.type === 'message');
  assert.ok(messageNotice, 'Customer replies should create an in-app notification');
  await expectStatus(`/account/notifications/${messageNotice._id}/read`, 404, { token: secondCustomer.token, method: 'PATCH' });
  await expectOk(`/account/notifications/${messageNotice._id}/read`, { token: customer.token, method: 'PATCH' });

  const productRequest = (await expectOk('/account/product-requests', {
    token: customer.token,
    method: 'POST',
    body: { name: 'Large steel stockpot', description: 'Commercial kitchen size', quantity: 12, targetPrice: 1900 },
  })).data;
  await expectOk(`/admin/product-requests/${productRequest._id}`, { token: admin.token, method: 'PATCH', body: { status: 'reviewing', adminNote: 'Checking product availability' } });

  await expectStatus(`/products?brand=unknown`, 400, { token: admin.token });
  await expectStatus('/products?stockStatus=unknown', 400, { token: admin.token });
  await expectStatus('/inventory?stockStatus=unknown', 400, { token: admin.token });
  await expectStatus('/orders?status=unknown', 400, { token: customer.token });
  await expectStatus('/orders?status%5B%24ne%5D=x', 400, { token: customer.token });
  await expectStatus('/public/products?category%5B%24ne%5D=x', 400);
  await expectStatus('/orders?status%5B%24ne%5D=x', 400, { token: customer.token });
  await expectStatus('/products?brand%5B%24gt%5D=', 400, { token: admin.token });
  await expectStatus('/products?%24where=true', 400, { token: admin.token });
  await expectStatus('/products?field.name=x', 400, { token: admin.token });
  await expectStatus('/public/products?field.name=x', 400);
  await expectStatus('/reports/sales?brand=unknown', 400, { token: admin.token });

  const invalidCategoryImage = await request('/categories', {
    token: admin.token,
    method: 'POST',
    body: { name: `Invalid Image ${suffix}`, imageUrl: 'javascript:alert(1)' },
  });
  assert.equal(invalidCategoryImage.response.status, 400, 'Category image URLs must be constrained to uploads or HTTPS');
  await expectStatus(`/products/${product._id}`, 400, {
    token: admin.token,
    method: 'PATCH',
    body: { imageUrl: 'data:text/html,unsafe' },
  });

  const quantity = 1;
  const otherQuantity = 1;
  const productBefore = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity: 51 }], paymentMethod: 'cod' },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: {
      items: [
        { product: product._id, quantity: 30 },
        { product: product._id, variantId: product._id, quantity: 21 },
      ],
      paymentMethod: 'cod',
    },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: Array.from({ length: 51 }, () => ({ product: product._id, quantity: 1 })), paymentMethod: 'cod' },
  });
  const rejectedAdminDiscount = await request('/orders', {
    token: admin.token,
    method: 'POST',
    body: {
      customer: customer.user._id,
      items: [{ product: product._id, quantity }],
      discount: product.sellingPrice * quantity + 1,
      paymentMethod: 'cod',
    },
  });
  assert.equal(rejectedAdminDiscount.response.status, 400, 'Admin discounts must not exceed the subtotal');

  const fullyDiscountedOrder = (await expectOk('/orders', {
    token: admin.token,
    method: 'POST',
    body: {
      customer: customer.user._id,
      items: [{ product: product._id, quantity }],
      discount: product.sellingPrice * quantity,
      tax: product.sellingPrice,
      paymentMethod: 'cod',
    },
  })).data;
  assert.equal(fullyDiscountedOrder.discount, fullyDiscountedOrder.subtotal);
  assert.equal(fullyDiscountedOrder.total, 0, 'An admin discount equal to subtotal must be accepted');
  assert.equal(fullyDiscountedOrder.tax, 0);
  await expectOk(`/orders/${fullyDiscountedOrder._id}/status`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'cancelled' },
  });

  const subtotal = product.sellingPrice * quantity + otherBrandProduct.sellingPrice * otherQuantity;
  const orderResult = await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: {
      items: [{ product: product._id, quantity }, { product: otherBrandProduct._id, quantity: otherQuantity }],
      paymentMethod: 'cod',
      shippingAddress: {
        province: 'Gandaki',
        district: 'Kaski',
        city: 'Pokhara',
        ward: '6',
        landmark: 'Lakeside Road',
        country: 'Nepal',
      },
      discount: subtotal,
      tax: subtotal,
      notes: 'Contact +977-9812345678 at Lakeside, Pokhara',
    },
  });
  const order = orderResult.data;
  assert.equal(order.shippingAddress, 'Gandaki, Kaski, Pokhara, Ward 6, Lakeside Road, Nepal');
  assert.equal(order.discount, 0, 'Customer-supplied discounts must be ignored');
  assert.equal(order.tax, 0, 'Tax must be calculated server-side, not supplied by the customer');
  assert.equal(order.total, subtotal, 'Customers must pay the undiscounted product total');
  const productAfterOrder = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  assert.equal(productAfterOrder, productBefore - quantity, 'Order must deduct stock');

  await expectStatus('/payments', 403, {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, amount: 1, method: 'cash' },
  });
  for (const status of ['processing', 'shipped', 'delivered']) {
    await expectOk(`/orders/${order._id}/status`, { token: admin.token, method: 'PATCH', body: { status } });
  }
  const deliveredOrder = (await expectOk(`/orders/${order._id}`, { token: customer.token })).data;
  assert.equal(deliveredOrder.status, 'delivered');
  assert.equal(deliveredOrder.delivery.city, 'Pokhara', 'Delivery records must use the submitted city');
  assert.equal(deliveredOrder.paymentStatus, 'paid', 'COD must be paid on delivery');
  const trackedOrder = await expectOk('/public/track', {
    method: 'POST',
    body: { orderNumber: order.orderNumber, phoneOrEmail: '+977 9800000011' },
  });
  assert.equal(trackedOrder.data.status, 'delivered');
  await expectStatus('/public/track', 404, {
    method: 'POST',
    body: { orderNumber: order.orderNumber, phoneOrEmail: '+977 9800000099' },
  });
  await expectStatus('/account/returns', 404, {
    token: secondCustomer.token,
    method: 'POST',
    body: { order: order._id, product: product._id, quantity, reason: 'Wrong account' },
  });
  const invoice = await request(`/orders/${order._id}/invoice`, { token: customer.token });
  assert.ok(invoice.response.ok, 'Delivered orders must have a printable invoice');
  assert.match(invoice.response.headers.get('content-type') || '', /text\/html/);
  assert.match(invoice.data, new RegExp(order.orderNumber));
  assert.match(invoice.data, /NPR/, 'Invoice totals and line prices must be displayed in NPR');
  assert.match(invoice.data, /onclick="window\.print\(\)"/, 'Printable invoices must expose a working print action');
  const adminInvoice = await request(`/orders/${order._id}/invoice`, { token: admin.token });
  assert.ok(adminInvoice.response.ok, 'Admins must be able to open customer invoices');
  await expectStatus(`/orders/${order._id}/invoice`, 404, { token: secondCustomer.token });
  const feedbackResult = await expectOk('/feedback', {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, rating: 5, priceRating: 4, deliveryTimeRating: 5, comment: 'E2E delivery feedback' },
  });
  const feedback = feedbackResult.data;
  const editedFeedback = (await expectOk(`/feedback/${feedback._id}`, {
    token: customer.token,
    method: 'PATCH',
    body: { rating: 4, comment: 'Updated while pending' },
  })).data;
  assert.equal(editedFeedback.status, 'pending', 'Editing pending feedback must keep/reset its status to pending');
  await expectOk(`/feedback/${feedback._id}`, { token: admin.token, method: 'PATCH', body: { status: 'published' } });
  const reviewedPublicProduct = (await expectOk(`/public/products/${product._id}`)).data;
  assert.ok(reviewedPublicProduct.reviews.count >= 1);
  assert.ok(reviewedPublicProduct.reviews.averageRating >= 1 && reviewedPublicProduct.reviews.averageRating <= 5);
  assert.ok(reviewedPublicProduct.reviews.reviews.some((review) => review.comment === 'Updated while pending' && review.rating === 4));
  assert.ok(reviewedPublicProduct.reviews.reviews.every((review) => Object.keys(review).every((key) => ['rating', 'comment', 'createdAt'].includes(key))), 'Public reviews must omit customer identity and contact fields');
  await expectStatus(`/feedback/${feedback._id}`, 409, {
    token: customer.token,
    method: 'PATCH',
    body: { comment: 'Published feedback is immutable for customers' },
  });
  const returnRequest = (await expectOk('/account/returns', {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, product: product._id, quantity, reason: 'Packaging was damaged' },
  })).data;
  await expectStatus('/account/returns', 409, {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, product: product._id, quantity, reason: 'Duplicate quantity request' },
  });
  await expectOk(`/admin/returns/${returnRequest._id}`, { token: admin.token, method: 'PATCH', body: { status: 'approved', adminNote: 'Approved for inspection' } });
  await expectOk(`/admin/returns/${returnRequest._id}`, { token: admin.token, method: 'PATCH', body: { status: 'refunded', adminNote: 'Refund recorded' } });
  const customerReturns = await expectOk('/account/returns', { token: customer.token });
  const completedReturn = customerReturns.data.find((item) => String(item._id) === String(returnRequest._id));
  assert.equal(completedReturn.status, 'refunded');
  assert.equal(completedReturn.refundAmount, order.items.find((item) => String(item.product) === String(product._id)).unitPrice * quantity);
  const refundedOrder = (await expectOk(`/orders/${order._id}`, { token: customer.token })).data;
  assert.equal(refundedOrder.paidAmount, order.total - completedReturn.refundAmount, 'Return refunds must reduce the order balance');
  const refundRecords = await expectOk(`/payments?order=${order._id}`, { token: admin.token });
  assert.ok(refundRecords.data.some((payment) => payment.kind === 'refund' && payment.amount === completedReturn.refundAmount));
  await expectStatus(`/admin/returns/${returnRequest._id}`, 409, { token: admin.token, method: 'PATCH', body: { status: 'approved' } });

  const reportDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' });
  const day = reportDay.format(new Date(order.createdAt));
  const extraSalesOrder = await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  });
  const adminPaymentOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod' },
  })).data;
  const recordedPayment = await expectOk('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: adminPaymentOrder._id, amount: adminPaymentOrder.total, method: 'cash' },
  });
  assert.equal(recordedPayment.orderPaymentStatus, 'paid', 'Administrators must be able to record valid payments');
  const replayOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod' },
  })).data;
  const replayTransactionId = `manual-replay-${suffix}`;
  const replayAmount = Math.floor(replayOrder.total / 2);
  const replayAttempts = await Promise.all([0, 1].map(() => request('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: replayOrder._id, amount: replayAmount, method: 'cash', transactionId: replayTransactionId },
  })));
  assert.deepEqual(replayAttempts.map((attempt) => attempt.response.status).sort(), [201, 409]);
  const replayPayments = await expectOk(`/payments?order=${replayOrder._id}`, { token: admin.token });
  assert.equal(replayPayments.data.filter((payment) => payment.transactionId === replayTransactionId).length, 1);
  const replayedOrder = (await expectOk(`/orders/${replayOrder._id}`, { token: admin.token })).data;
  assert.equal(replayedOrder.paidAmount, replayAmount, 'A duplicate transaction must not increase paidAmount');
  assert.equal(replayedOrder.paymentStatus, 'partial', 'A duplicate partial transaction must not settle an order');

  // Two partial payments, then refunding one via PATCH /payments/:id must not double-deduct paidAmount
  const splitOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity: 2 }], paymentMethod: 'cod' },
  })).data;
  const halfAmount = Math.floor(splitOrder.total / 2);
  const otherHalf = Math.round((splitOrder.total - halfAmount) * 100) / 100;
  const firstHalfPayment = (await expectOk('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: splitOrder._id, amount: halfAmount, method: 'cash', transactionId: `split-1-${suffix}` },
  })).data;
  await expectOk('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: splitOrder._id, amount: otherHalf, method: 'cash', transactionId: `split-2-${suffix}` },
  });
  const refundedHalf = await expectOk(`/payments/${firstHalfPayment._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'refunded' },
  });
  assert.equal(refundedHalf.orderPaymentStatus, 'partial', 'Refunding one of two partial payments must keep order partially paid');
  const splitOrderAfterRefund = (await expectOk(`/orders/${splitOrder._id}`, { token: admin.token })).data;
  assert.equal(splitOrderAfterRefund.paidAmount, otherHalf, 'Partial payment refund must not subtract amount twice');

  // Discounted order return refund must not fail or exceed paid total
  const discountedOrder = (await expectOk('/orders', {
    token: admin.token,
    method: 'POST',
    body: {
      customer: customer.user._id,
      items: [{ product: product._id, quantity: 1 }],
      discount: Math.round(product.sellingPrice * 0.25 * 100) / 100,
      paymentMethod: 'cod',
    },
  })).data;
  for (const nextStatus of ['processing', 'shipped', 'delivered']) {
    await expectOk(`/orders/${discountedOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: nextStatus } });
  }
  const discountedReturn = (await expectOk('/account/returns', {
    token: customer.token,
    method: 'POST',
    body: { order: discountedOrder._id, product: product._id, quantity: 1, reason: 'Discounted order return test' },
  })).data;
  await expectOk(`/admin/returns/${discountedReturn._id}`, { token: admin.token, method: 'PATCH', body: { status: 'approved' } });
  const refundedDiscountedReturn = (await expectOk(`/admin/returns/${discountedReturn._id}`, { token: admin.token, method: 'PATCH', body: { status: 'refunded' } })).data;
  assert.equal(refundedDiscountedReturn.refundAmount, discountedOrder.total, 'Return refund on discounted order must reflect net paid amount');
  const sales = (await expectOk(`/reports/sales?from=${day}&to=${day}`, { token: admin.token })).data;
  assert.ok(sales.orderCount >= 1 && sales.revenue >= order.total, 'Sales report must include the test order');
  const brandedSales = (await expectOk(`/reports/sales?from=${day}&to=${day}&brand=${encodeURIComponent(product.brand)}`, { token: admin.token })).data;
  const firstOrdersPage = await expectOk('/orders?limit=100&page=1', { token: admin.token });
  const allOrders = [...firstOrdersPage.data];
  for (let page = 2; page <= firstOrdersPage.pagination.pages; page += 1) {
    const ordersPage = await expectOk(`/orders?limit=100&page=${page}`, { token: admin.token });
    allOrders.push(...ordersPage.data);
  }
  const expectedBrandOrders = allOrders.filter((item) => item.status !== 'cancelled'
    && item.items.some((line) => line.brand === product.brand)
    && reportDay.format(new Date(item.createdAt)) === day).length;
  assert.equal(brandedSales.orderCount, expectedBrandOrders);

  const onlineOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const firstConfirmation = await request(`/payments/${onlineOrder._id}`, { token: customer.token, method: 'POST', body: {} });
  assert.equal(firstConfirmation.response.status, 201, 'Mock online payment should be enabled in development');
  const duplicateConfirmation = await request(`/payments/${onlineOrder._id}`, { token: customer.token, method: 'POST', body: {} });
  assert.equal(duplicateConfirmation.response.status, 200);
  const onlinePayments = await expectOk(`/payments?order=${onlineOrder._id}`, { token: customer.token });
  assert.equal(onlinePayments.data.filter((payment) => ['paid', 'completed'].includes(payment.status)).length, 1, 'Repeated online confirmation must not duplicate paid payments');
  const pendingOnlinePayment = onlinePayments.data.find((payment) => payment.status === 'pending');
  assert.ok(pendingOnlinePayment);
  await expectStatus(`/payments/${pendingOnlinePayment._id}`, 409, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'paid' },
  });

  const retryOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online' },
  })).data;
  const failedTransactionId = `failed-${suffix}`;
  const failedPayment = await request(`/payments/${retryOrder._id}`, {
    token: customer.token,
    method: 'POST',
    body: { simulateFailure: true, transactionId: failedTransactionId },
  });
  assert.equal(failedPayment.response.status, 402);
  await expectStatus(`/payments/${retryOrder._id}`, 409, {
    token: customer.token,
    method: 'POST',
    body: { transactionId: failedTransactionId },
  });
  const retriedPayment = await request(`/payments/${retryOrder._id}`, {
    token: customer.token,
    method: 'POST',
    body: { transactionId: `retry-${suffix}` },
  });
  assert.equal(retriedPayment.response.status, 201, 'Failed mock payments must be retryable');

  const cancelledOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  await expectOk(`/orders/${cancelledOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'cancelled' } });
  await expectStatus(`/payments/${cancelledOrder._id}`, 409, { token: customer.token, method: 'POST', body: {} });
  await expectStatus('/payments', 409, {
    token: admin.token,
    method: 'POST',
    body: { order: cancelledOrder._id, amount: 1, method: 'cash' },
  });
  const cancelledDelivery = await expectOk(`/deliveries?order=${cancelledOrder._id}`, { token: customer.token });
  await expectStatus(`/deliveries/${cancelledDelivery.data[0]._id}`, 409, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'delivered' },
  });

  const deliveryOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const deliveryRows = await expectOk(`/deliveries?order=${deliveryOrder._id}`, { token: customer.token });
  const deliveryId = deliveryRows.data[0]._id;
  await expectStatus(`/deliveries/${deliveryId}`, 409, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  await expectOk(`/orders/${deliveryOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'processing' } });
  await expectOk(`/orders/${deliveryOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectStatus(`/orders/${deliveryOrder._id}/cancel`, 409, { token: customer.token, method: 'POST' });
  await expectOk(`/deliveries/${deliveryId}`, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  await expectStatus(`/deliveries/${deliveryId}`, 409, { token: admin.token, method: 'PATCH', body: { status: 'failed' } });
  const repeatedDeliveryUpdate = await expectOk(`/deliveries/${deliveryId}`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'delivered', notes: 'Delivered; recipient confirmed' },
  });
  assert.equal(repeatedDeliveryUpdate.data.status, 'delivered', 'Repeated delivery completion must be idempotent');
  assert.equal(repeatedDeliveryUpdate.data.notes, 'Delivered; recipient confirmed', 'Other delivery fields must still update after delivery');
  const deliveryCompletedOrder = (await expectOk(`/orders/${deliveryOrder._id}`, { token: customer.token })).data;
  assert.equal(deliveryCompletedOrder.status, 'delivered');
  assert.equal(deliveryCompletedOrder.paymentStatus, 'paid', 'Delivery completion must use the shared COD payment transition');

  const codPaymentList = await expectOk(`/payments?order=${order._id}`, { token: admin.token });
  const codPayment = codPaymentList.data.find((item) => item.status === 'paid');
  assert.ok(codPayment);
  await expectOk(`/payments/${codPayment._id}`, { token: admin.token, method: 'PATCH', body: { status: 'completed' } });
  await expectStatus('/payments', 409, {
    token: admin.token,
    method: 'POST',
    body: { order: order._id, amount: 1, method: 'cash' },
  });

  const authTestEmail = `auth-${suffix}@example.com`;
  const authTestPassword = 'AuthE2ETest123!';
  await expectOk('/auth/register', {
    method: 'POST',
    body: { name: 'Auth Test User', email: authTestEmail, password: authTestPassword, phone: '+977 9800000013' },
  });
  const authTestUser = await login(authTestEmail, authTestPassword, 'customer');
  await expectStatus('/auth/me', 400, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: `changed-${suffix}@example.com` },
  });
  await expectStatus('/auth/me', 400, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { password: 'ChangedE2E123!' },
  });
  await expectStatus('/auth/me', 401, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: `changed-${suffix}@example.com`, currentPassword: 'WrongCurrent123!' },
  });
  const changedEmail = `changed-${suffix}@example.com`;
  await expectOk('/auth/me', {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: changedEmail, currentPassword: authTestPassword },
  });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const newPassword = 'ChangedE2E123!';
  await expectOk('/auth/me', {
    token: authTestUser.token,
    method: 'PATCH',
    body: { password: newPassword, currentPassword: authTestPassword },
  });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await expectStatus('/auth/me', 401, { token: authTestUser.token });
  await expectStatus('/auth/login', 401, {
    method: 'POST',
    body: { email: changedEmail, password: authTestPassword },
  });
  const refreshedAuthUser = await login(changedEmail, newPassword, 'customer');
  await expectOk('/auth/me', { token: refreshedAuthUser.token });

  const preOrderProduct = (await expectOk(`/products/${otherBrandProduct._id}`, { token: admin.token })).data;
  const originalAvailability = preOrderProduct.availabilityStatus;
  await expectOk(`/products/${preOrderProduct._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { stock: 3 },
  });
  const preOrderOpeningStock = 3;
  const preOrderQuantity = 2;
  await expectOk(`/products/${preOrderProduct._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { availabilityStatus: 'pre-order' },
  });
  const preOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: preOrderProduct._id, quantity: preOrderOpeningStock + preOrderQuantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const stockAfterPreOrder = (await expectOk(`/products/${preOrderProduct._id}`, { token: admin.token })).data.stock;
  assert.equal(stockAfterPreOrder, 0);
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'processing' } });
  await expectStatus(`/orders/${preOrder._id}/status`, 409, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectOk('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: preOrderProduct._id, type: 'add', quantity: preOrderQuantity, reason: 'E2E pre-order fulfillment' },
  });
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  const fulfilledProduct = (await expectOk(`/products/${preOrderProduct._id}`, { token: admin.token })).data;
  assert.equal(fulfilledProduct.stock, 0, 'Shipping must deduct the pre-order remainder');
  await expectOk('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: preOrderProduct._id, type: 'set', quantity: preOrderOpeningStock, reason: 'E2E stock restoration' },
  });
  await expectOk(`/products/${preOrderProduct._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { availabilityStatus: originalAvailability || 'in-stock' },
  });

  const purchaseQuantity = 4;
  const purchaseUnitCost = product.costPrice + 17;
  const purchaseRange = new URLSearchParams({
    from: new Date(Date.now() - 1000).toISOString(),
    to: new Date(Date.now() + 60_000).toISOString(),
  }).toString();
  const purchasesBefore = (await expectOk(`/reports/purchases?${purchaseRange}`, { token: admin.token })).data.data;
  const previousPurchase = purchasesBefore.find((row) => row.sku === product.sku);
  const previousPurchaseQuantity = previousPurchase?.quantity || 0;
  const previousPurchaseCost = previousPurchase?.totalCost || 0;
  const stockBeforePurchase = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  await expectOk('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: product._id, type: 'purchase', quantity: purchaseQuantity, unitCost: purchaseUnitCost, reason: 'E2E restock' },
  });
  const stockAfterPurchase = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  assert.equal(stockAfterPurchase, stockBeforePurchase + purchaseQuantity);
  const purchasesAfter = (await expectOk(`/reports/purchases?${purchaseRange}`, { token: admin.token })).data.data;
  const receivedPurchase = purchasesAfter.find((row) => row.sku === product.sku);
  assert.equal(receivedPurchase.quantity - previousPurchaseQuantity, purchaseQuantity);
  assert.equal(receivedPurchase.totalCost - previousPurchaseCost, purchaseQuantity * purchaseUnitCost);
  const salesVsPurchases = (await expectOk(`/reports/sales-vs-purchases?from=${day}&to=${day}`, { token: admin.token })).data.data;
  assert.ok(salesVsPurchases.length);
  const csv = await request(`/reports/sales-vs-purchases/export?from=${day}&to=${day}`, { token: admin.token });
  assert.equal(csv.response.status, 200);
  assert.match(csv.response.headers.get('content-type') || '', /text\/csv/);

  let campaignId;
  let campaignOrderId;
  let reorderedOrderId;
  try {
    const campaign = (await expectOk('/campaigns', {
      token: admin.token,
      method: 'POST',
      body: {
        title: `E2E retail offer ${suffix}`,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
        percentDiscount: 10,
        products: [product._id],
      },
    })).data;
    campaignId = campaign._id;
    const publicProduct = (await expectOk(`/public/products/${product._id}`)).data;
    assert.equal(publicProduct.sellingPrice, Math.round(product.sellingPrice * 0.9 * 100) / 100);
    const customerCampaignProduct = (await expectOk(`/products/${product._id}`, { token: customer.token })).data;
    assert.equal(customerCampaignProduct.sellingPrice, Math.round(product.sellingPrice * 0.9 * 100) / 100);
    assert.ok((await expectOk('/public/campaigns')).data.some((item) => item.id === campaignId));

    const campaignOrder = (await expectOk('/orders', {
      token: customer.token,
      method: 'POST',
      body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod' },
    })).data;
    campaignOrderId = campaignOrder._id;
    const expectedUnitPrice = Math.round(product.sellingPrice * 0.9 * 100) / 100;
    assert.equal(campaignOrder.items[0].unitPrice, expectedUnitPrice, 'Orders must apply campaign discounts server-side');
    assert.equal(campaignOrder.total, expectedUnitPrice * quantity);
    await expectStatus(`/orders/${campaignOrderId}/cancel`, 404, { token: secondCustomer.token, method: 'POST' });
    await expectOk(`/orders/${campaignOrderId}/cancel`, { token: customer.token, method: 'POST' });
    const reordered = (await expectOk(`/orders/${campaignOrderId}/reorder`, { token: customer.token, method: 'POST' })).data;
    reorderedOrderId = reordered._id;
    assert.equal(reordered.items[0].unitPrice, expectedUnitPrice, 'Reorders must use current server-side pricing');
    await expectOk(`/orders/${reorderedOrderId}/cancel`, { token: customer.token, method: 'POST' });
  } finally {
    if (campaignOrderId) await request(`/orders/${campaignOrderId}/cancel`, { token: customer.token, method: 'POST' });
    if (reorderedOrderId) await request(`/orders/${reorderedOrderId}/cancel`, { token: customer.token, method: 'POST' });
    if (campaignId) await request(`/campaigns/${campaignId}`, { token: admin.token, method: 'DELETE' });
  }

  const uploadDirectory = path.resolve(backendRoot, process.env.UPLOAD_DIR || 'uploads');
  const existingUploadFiles = fs.existsSync(uploadDirectory) ? fs.readdirSync(uploadDirectory) : [];
  const invalidImageForm = new FormData();
  invalidImageForm.append('image', new Blob(['<html>not an image</html>'], { type: 'image/png' }), 'fake.html');
  await expectStatus('/uploads', 400, { token: admin.token, method: 'POST', form: invalidImageForm });
  const filesAfterInvalidUpload = fs.existsSync(uploadDirectory) ? fs.readdirSync(uploadDirectory) : [];
  assert.deepEqual(filesAfterInvalidUpload, existingUploadFiles, 'Rejected image uploads must be removed from disk');
  const validImageForm = new FormData();
  validImageForm.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'should-be-renamed.html');
  const uploadedImage = (await expectOk('/uploads', { token: admin.token, method: 'POST', form: validImageForm })).data;
  assert.match(uploadedImage.url, /\.png$/, 'Upload extension must be based on verified bytes');
  const staticRoot = api.replace(/\/api\/?$/, '');
  const staticResponse = await fetch(`${staticRoot}${uploadedImage.url}`);
  assert.equal(staticResponse.status, 200);
  assert.equal(staticResponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(staticResponse.headers.get('content-security-policy'), "default-src 'none'; sandbox");
  for (let uploadAttempt = 0; uploadAttempt < 8; uploadAttempt += 1) {
    await expectStatus('/uploads', 400, { token: admin.token, method: 'POST', form: new FormData() });
  }
  await expectStatus('/uploads', 429, { token: admin.token, method: 'POST', form: new FormData() });
  const savedUploadPath = path.resolve(uploadDirectory, path.basename(uploadedImage.filename));
  assert.ok(savedUploadPath.startsWith(`${uploadDirectory}${path.sep}`), 'Upload cleanup path must remain inside upload directory');
  fs.unlinkSync(savedUploadPath);

  const invalidStock = await request('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: product._id, type: 'remove', quantity: stockAfterPurchase + 1, reason: 'E2E negative-stock rejection' },
  });
  assert.equal(invalidStock.response.status, 409);

  const verifiedOnlyServer = await startTestServer('production', 'false', { REQUIRE_CUSTOMER_VERIFICATION: 'true' });
  try {
    const unverifiedCustomer = await login(email, customerPassword, 'customer', verifiedOnlyServer.base);
    await expectStatus('/orders', 403, {
      token: unverifiedCustomer.token,
      method: 'POST',
      body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'cod' },
      base: verifiedOnlyServer.base,
    });
    const messagingCustomer = await login(secondEmail, customerPassword, 'customer', verifiedOnlyServer.base);
    const messagePhotoForm = new FormData();
    messagePhotoForm.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'message.png');
    let messagePhotoPath;
    try {
      const photo = (await expectOk('/uploads/message-image', {
        token: messagingCustomer.token,
        method: 'POST',
        form: messagePhotoForm,
        base: verifiedOnlyServer.base,
      })).data;
      messagePhotoPath = path.resolve(uploadDirectory, path.basename(photo.filename));
      assert.ok(messagePhotoPath.startsWith(`${uploadDirectory}${path.sep}`), 'Customer message upload cleanup must remain inside upload directory');
      const sentMessage = (await expectOk('/account/messages', {
        token: messagingCustomer.token,
        method: 'POST',
        body: { body: 'Shared a photo.', imageUrl: photo.url },
        base: verifiedOnlyServer.base,
      })).data;
      assert.equal(sentMessage.messages.at(-1).imageUrl, photo.url, 'Unverified customers should be able to send photos in messages');
      const blobImageUrl = 'https://test.public.blob.vercel-storage.com/message-photo.png';
      const blobPhotoMessage = (await expectOk('/account/messages', {
        token: messagingCustomer.token,
        method: 'POST',
        body: { body: 'Shared a stored photo.', imageUrl: blobImageUrl },
        base: verifiedOnlyServer.base,
      })).data;
      assert.equal(blobPhotoMessage.messages.at(-1).imageUrl, blobImageUrl, 'Messages should accept durable Blob photo URLs');
      const profile = (await expectOk(`/customers/${messagingCustomer.user._id}/profile`, {
        token: admin.token,
        base: verifiedOnlyServer.base,
      })).data;
      assert.equal(profile.customer.email, secondEmail);
      assert.ok(profile.messages.some((message) => message.imageUrl === photo.url), 'Admin customer profiles should show uploaded message photos');
      assert.ok(profile.messages.some((message) => message.imageUrl === blobImageUrl), 'Admin customer profiles should show durable message photos');
      await expectStatus(`/customers/${messagingCustomer.user._id}/profile`, 403, {
        token: messagingCustomer.token,
        base: verifiedOnlyServer.base,
      });
    } finally {
      if (messagePhotoPath && fs.existsSync(messagePhotoPath)) fs.unlinkSync(messagePhotoPath);
    }
  } finally {
    await stopServer(verifiedOnlyServer.child);
  }

  const productionServer = await startTestServer('production', 'true', { REQUIRE_CUSTOMER_VERIFICATION: 'false' });
  try {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const cachedPublicResponse = await request('/public/products?limit=1', { base: productionServer.base });
    assert.equal(cachedPublicResponse.response.status, 200);
    const disallowedCors = await request('/health', {
      base: productionServer.base,
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(disallowedCors.response.status, 403, 'Disallowed CORS origin must return 403 rather than 500');
    assert.equal(cachedPublicResponse.response.headers.get('cache-control'), 'public, max-age=60', 'Successful public reads should be cached briefly in the browser');
    assert.equal(cachedPublicResponse.response.headers.get('ratelimit-limit'), '1000', 'Public routes must use their separate higher request limit');
    for (let refresh = 0; refresh < 31; refresh += 1) {
      for (const pathname of ['/public/currency', '/public/categories', '/public/products?limit=1']) {
        const result = await request(pathname, { base: productionServer.base });
        assert.equal(result.response.status, 200, `Public catalog refresh request ${pathname} must remain available`);
      }
    }
    const productionCustomer = await login(email, customerPassword, 'customer', productionServer.base);
    const productionOrder = (await expectOk('/orders', {
      token: productionCustomer.token,
      method: 'POST',
      body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online' },
      base: productionServer.base,
    })).data;
    await expectStatus(`/payments/${productionOrder._id}`, 403, {
      token: productionCustomer.token,
      method: 'POST',
      body: {},
      base: productionServer.base,
    });

    const writeAttempts = [];
    for (let index = 0; index < 3; index += 1) {
      writeAttempts.push(await request('/orders', { token: productionCustomer.token, method: 'POST', base: productionServer.base }));
    }
    assert.equal(writeAttempts.at(-1).response.status, 429, 'Write requests must have a stricter rate limit');
    let finalRead;
    for (let index = 0; index < 14; index += 1) {
      finalRead = await request('/products', { token: productionCustomer.token, base: productionServer.base });
    }
    assert.equal(finalRead.response.status, 429, 'General API requests must be rate limited');
    assert.match(productionServer.logs(), /GET \/api\/health.*200/, 'Production must use combined request logging');
    assert.doesNotMatch(productionServer.logs(), /Non-production mode/, 'Production startup must not log the non-production warning');
    await expectOk(`/orders/${productionOrder._id}/status`, {
      token: admin.token,
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
  } finally {
    await stopServer(productionServer.child);
  }

  const developmentServer = await startTestServer('development');
  try {
    assert.match(
      developmentServer.logs(),
      /Non-production mode has detailed errors enabled and mock online payments disabled/,
      'Non-production startup must warn that mock payments are disabled by default',
    );
  } finally {
    await stopServer(developmentServer.child);
  }

  for (const stock of startingStocks) {
    await expectOk('/inventory/update-stock', {
      token: admin.token,
      method: 'POST',
      body: { productId: stock.productId, type: 'set', quantity: stock.quantity, reason: 'adjustment', notes: 'E2E test stock restoration' },
    });
  }

  console.log('E2E passed: order limits/pricing, payment authorization/idempotency/refund ledger, customer account ownership, product privacy, upload validation, auth/JWT controls, query sanitizing, delivery transitions, feedback immutability, rate limits/CORS, seed guards, CSV safety, inventory restocking, reports and invoices.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
