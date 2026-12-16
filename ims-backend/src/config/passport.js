const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { findGoogleAdmin, findOrCreateGoogleCustomer } = require('../services/googleAccountService');

const PRODUCTION_GOOGLE_CALLBACK_URL = 'https://nk-gupta-stores.vercel.app/api/auth/google/callback';
const LOCAL_CALLBACK_URL = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i;

function googleCallbackUrl() {
  const callbackUrl = process.env.GOOGLE_CALLBACK_URL?.trim();
  if (process.env.NODE_ENV === 'production' && LOCAL_CALLBACK_URL.test(callbackUrl || '')) {
    return PRODUCTION_GOOGLE_CALLBACK_URL;
  }
  if (process.env.NODE_ENV !== 'production' && LOCAL_CALLBACK_URL.test(callbackUrl || '')) {
    const frontendOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5180').split(',')[0].trim();
    if (LOCAL_CALLBACK_URL.test(frontendOrigin)) {
      return `${new URL(frontendOrigin).origin}/api/auth/google/callback`;
    }
  }
  return callbackUrl;
}

function googleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID
    && process.env.GOOGLE_CLIENT_SECRET
    && googleCallbackUrl());
}

function configurePassport(passport) {
  if (!googleOAuthConfigured()) return;
  passport.use('google', new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: googleCallbackUrl(),
    scope: ['profile', 'email'],
    state: true,
    pkce: 'S256',
    passReqToCallback: true,
  }, async (req, _accessToken, _refreshToken, profile, done) => {
    try {
      const role = req.session?.googleRole;
      if (role !== 'customer' && role !== 'admin') {
        const error = new Error('Google sign-in role is invalid');
        error.code = 'GOOGLE_ACCOUNT_NOT_ALLOWED';
        return done(null, false, { code: error.code });
      }
      const user = role === 'admin'
        ? await findGoogleAdmin(profile)
        : await findOrCreateGoogleCustomer(profile);
      return done(null, user);
    } catch (error) {
      if (['GOOGLE_ACCOUNT_NOT_ALLOWED', 'GOOGLE_ACCOUNT_LINK_CONFLICT', 'GOOGLE_IDENTITY_INVALID'].includes(error.code)) {
        return done(null, false, { code: error.code });
      }
      done(error);
    }
  }));
}

module.exports = { configurePassport, googleOAuthConfigured };
