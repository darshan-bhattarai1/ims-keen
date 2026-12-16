const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { Passport } = require('passport');
const googlePassport = require('passport');
const User = require('../src/models/User');
const { findGoogleAdmin } = require('../src/services/googleAccountService');
const { configurePassport } = require('../src/config/passport');
const authController = require('../src/controllers/authController');

async function run() {
  const originalEnvironment = Object.fromEntries(
    ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL']
      .map((key) => [key, process.env[key]]),
  );
  const originalAuthenticate = googlePassport.authenticate;
  try {
    process.env.GOOGLE_CLIENT_ID = 'google-admin-test-client';
    process.env.GOOGLE_CLIENT_SECRET = 'google-admin-test-secret';
    process.env.GOOGLE_CALLBACK_URL = 'https://example.test/auth/google/callback';
    googlePassport.authenticate = (name, options) => {
      assert.equal(name, 'google');
      assert.equal(options.prompt, 'select_account');
      return (request) => { request.googleStarted = true; };
    };
    for (const [role, expectedPath] of [['admin', '/admin'], ['customer', '/shop']]) {
      const request = {
        query: { role, consent: '1', adult: '1' },
        session: {
          regenerate(callback) { callback(null); },
          save(callback) { callback(null); },
        },
      };
      const response = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
      };
      authController.startGoogleLogin(request, response, (error) => { throw error; });
      assert.equal(request.session.googleRole, role);
      assert.equal(request.session.googleReturnTo, expectedPath);
      assert.equal(request.googleStarted, true);
    }
  } finally {
    googlePassport.authenticate = originalAuthenticate;
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const adminUser = {
    id: 'google-admin-id',
    role: 'admin',
    isActive: true,
    email: 'admin@example.com',
    emailVerified: true,
    googleId: undefined,
    async save() {},
  };
  const customerUser = {
    id: 'google-customer-id',
    role: 'customer',
    isActive: true,
    email: 'customer@example.com',
    emailVerified: true,
    googleId: undefined,
    async save() {},
  };
  const inactiveAdmin = {
    id: 'inactive-admin-id',
    role: 'admin',
    isActive: false,
    email: 'inactive-admin@example.com',
    emailVerified: true,
    googleId: undefined,
    async save() {},
  };
  const conflictAdmin = {
    id: 'conflict-admin-id',
    role: 'admin',
    isActive: true,
    email: 'conflict@example.com',
    emailVerified: true,
    googleId: 'another-google-account',
    async save() {},
  };
  const usersByEmail = {
    [adminUser.email]: adminUser,
    [customerUser.email]: customerUser,
    [inactiveAdmin.email]: inactiveAdmin,
    [conflictAdmin.email]: conflictAdmin,
  };
  let accountCreated = false;
  User.findOne = (filter) => ({
    select: async () => filter.googleId ? null : usersByEmail[filter.email] || null,
  });
  User.create = async () => {
    accountCreated = true;
    throw new Error('Google administrator sign-in must not create accounts');
  };

  try {
    const linkedAdmin = await findGoogleAdmin({
      id: 'google-sub-admin',
      displayName: 'Admin User',
      emails: [{ value: 'Admin@example.com', verified: true }],
    });
    assert.equal(linkedAdmin.role, 'admin');
    assert.equal(linkedAdmin.googleId, 'google-sub-admin');

    for (const [email, googleId] of [
      [customerUser.email, 'google-sub-customer'],
      [inactiveAdmin.email, 'google-sub-inactive'],
      ['new@example.com', 'google-sub-new'],
    ]) {
      await assert.rejects(
        findGoogleAdmin({ id: googleId, emails: [{ value: email, verified: true }] }),
        (error) => error.code === 'GOOGLE_ACCOUNT_NOT_ALLOWED',
      );
    }

    await assert.rejects(
      findGoogleAdmin({
        id: 'google-sub-conflict',
        emails: [{ value: conflictAdmin.email, verified: true }],
      }),
      (error) => error.code === 'GOOGLE_ACCOUNT_LINK_CONFLICT',
    );
    assert.equal(accountCreated, false, 'Google administrator sign-in must never create or promote accounts');
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }

  const passportEnvironment = Object.fromEntries(
    ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL']
      .map((key) => [key, process.env[key]]),
  );
  const originalUserFindOne = User.findOne;
  try {
    process.env.GOOGLE_CLIENT_ID = 'google-admin-test-client';
    process.env.GOOGLE_CLIENT_SECRET = 'google-admin-test-secret';
    process.env.GOOGLE_CALLBACK_URL = 'https://example.test/auth/google/callback';
    adminUser.googleId = undefined;
    User.findOne = (filter) => ({
      select: async () => filter.googleId
        ? null
        : filter.email === adminUser.email ? adminUser : null,
    });
    const passport = new Passport();
    configurePassport(passport);
    const strategy = passport._strategy('google');
    const verify = (role) => new Promise((resolve, reject) => {
      strategy._verify(
        { session: { googleRole: role } },
        null,
        null,
        { id: 'google-sub-passport', emails: [{ value: adminUser.email, verified: true }] },
        (error, user, info) => error ? reject(error) : resolve({ user, info }),
      );
    });
    const adminAuthentication = await verify('admin');
    assert.equal(adminAuthentication.user.role, 'admin');
    const customerAuthentication = await verify('customer');
    assert.equal(customerAuthentication.user, false, 'A customer Google flow must not authenticate an admin account');
    assert.equal(customerAuthentication.info.code, 'GOOGLE_ACCOUNT_NOT_ALLOWED');
    const invalidRoleAuthentication = await verify(undefined);
    assert.equal(invalidRoleAuthentication.user, false, 'OAuth must require an account role in its session');
  } finally {
    User.findOne = originalUserFindOne;
    for (const [key, value] of Object.entries(passportEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  const originalFindById = User.findById;
  const originalJwtSecret = process.env.JWT_SECRET;
  try {
    process.env.JWT_SECRET = 'google-admin-auth-test-secret';
    const responseFor = (role, currentUser) => {
      const response = {
        statusCode: 200,
        headers: {},
        status(code) { this.statusCode = code; return this; },
        setHeader(key, value) { this.headers[key] = value; },
        clearCookie() {},
        json(body) { this.body = body; return this; },
      };
      const request = {
        session: {
          googleUserId: currentUser.id,
          googleRole: role,
          googleReturnTo: '/admin',
          destroy(callback) { callback(null); },
        },
        get: () => 'http://localhost:5180',
      };
      return { request, response };
    };

    User.findById = async () => customerUser;
    let attempt = responseFor('admin', customerUser);
    await authController.exchangeGoogleLogin(
      attempt.request,
      attempt.response,
      (error) => { throw error; },
    );
    assert.equal(attempt.response.statusCode, 401, 'Admin OAuth exchange must reject customer accounts');

    User.findById = async () => adminUser;
    attempt = responseFor('admin', adminUser);
    await authController.exchangeGoogleLogin(
      attempt.request,
      attempt.response,
      (error) => { throw error; },
    );
    assert.equal(attempt.response.statusCode, 200);
    assert.equal(jwt.decode(attempt.response.body.token).role, 'admin');
    assert.equal(attempt.response.body.returnTo, '/admin');
  } finally {
    User.findById = originalFindById;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  }
}

if (require.main === module) {
  run()
    .then(() => console.log('Google administrator access tests passed'))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = run;
