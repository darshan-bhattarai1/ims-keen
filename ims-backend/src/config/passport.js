const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { findOrCreateGoogleCustomer } = require('../services/googleAccountService');

function googleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID
    && process.env.GOOGLE_CLIENT_SECRET
    && process.env.GOOGLE_CALLBACK_URL);
}

function configurePassport(passport) {
  if (!googleOAuthConfigured()) return;
  passport.use('google', new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_CALLBACK_URL,
    scope: ['profile', 'email'],
    state: true,
    pkce: 'S256',
  }, async (_accessToken, _refreshToken, profile, done) => {
    try {
      done(null, await findOrCreateGoogleCustomer(profile));
    } catch (error) {
      if (['GOOGLE_ACCOUNT_NOT_ALLOWED', 'GOOGLE_ACCOUNT_LINK_CONFLICT', 'GOOGLE_IDENTITY_INVALID'].includes(error.code)) {
        return done(null, false, { code: error.code });
      }
      done(error);
    }
  }));
}

module.exports = { configurePassport, googleOAuthConfigured };
