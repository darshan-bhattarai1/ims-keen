const express = require('express');
const rateLimit = require('express-rate-limit');
const passport = require('passport');
const auth = require('../controllers/authController');
const adminAccess = require('../controllers/adminAccessController');
const { googleOAuthConfigured } = require('../config/passport');
const { allowRoles, protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  authRegister, authLogin, authPhoneCheck, authPasswordResetCheck, authPhoneVerify, authAdminPhoneLogin, authEmailVerify, authFirebaseLogin, profileUpdate, adminInvitationLookup,
} = require('../validation/schemas');

const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const adminAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const adminPhoneAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const phoneCheckLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const passwordResetCheckLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many password recovery attempts. Please wait five minutes before trying again.' },
});
const frontendOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5180').split(',')[0].trim();
const googleSignInUrl = (req) => `${frontendOrigin}${req.session?.googleRole === 'admin' ? '/admin/login' : '/login'}`;

router.post('/logout', auth.logout);
router.post('/admin-invitations/lookup', authLimiter, validate(adminInvitationLookup), adminAccess.invitationDetails);
router.post('/register', authLimiter, validate(authRegister), auth.register);
router.post('/password-reset/check', passwordResetCheckLimiter, validate(authPasswordResetCheck), auth.checkPasswordResetAccount);
router.post('/login', authLimiter, validate(authLogin), auth.login);
router.post('/firebase/login', authLimiter, validate(authFirebaseLogin), auth.firebaseLogin);
router.post('/admin/phone-check', phoneCheckLimiter, validate(authPhoneCheck), auth.checkAdminPhone);
router.get('/google', authLimiter, auth.startGoogleLogin);
router.get('/google/callback', authLimiter, (req, res, next) => {
  if (!googleOAuthConfigured()) return res.redirect(303, `${googleSignInUrl(req)}?googleError=1`);
  return passport.authenticate('google', {
    session: false,
  }, (error, user, info) => {
    if (error) return next(error);
    if (!user) {
      const code = /^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(info?.code || '') ? info.code : 'GOOGLE_AUTH_FAILED';
      console.warn(`Google OAuth callback rejected (${code})`);
      const errorType = info?.code === 'GOOGLE_ACCOUNT_NOT_ALLOWED' ? 'account' : '1';
      return res.redirect(302, `${googleSignInUrl(req)}?googleError=${errorType}`);
    }
    req.user = user;
    return next();
  })(req, res, next);
}, auth.finishGoogleLogin);
router.post('/google/exchange', authLimiter, auth.exchangeGoogleLogin);
router.post('/admin/phone-login', adminPhoneAuthLimiter, validate(authAdminPhoneLogin), auth.adminPhoneLogin);
router.post('/phone/verify', authLimiter, protect, allowRoles('customer', 'admin'), validate(authPhoneVerify), auth.verifyPhone);
router.post('/email/verify', authLimiter, protect, allowRoles('customer', 'admin'), validate(authEmailVerify), auth.verifyEmail);
router.post('/admin/login', adminAuthLimiter, validate(authLogin), auth.adminLogin);
router.get('/me', protect, auth.me);
router.patch('/me', protect, validate(profileUpdate), auth.updateMe);
router.put('/me', protect, validate(profileUpdate), auth.updateMe);

module.exports = router;
