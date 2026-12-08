const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../controllers/authController');
const { allowRoles, protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  authRegister, authLogin, authGoogle, authPasswordResetCheck, authPhoneVerify, authAdminPhoneLogin, authEmailVerify, authFirebaseLogin, profileUpdate,
} = require('../validation/schemas');

const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const adminAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const adminPhoneAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const passwordResetCheckLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many password recovery attempts. Please wait five minutes before trying again.' },
});

router.post('/register', authLimiter, validate(authRegister), auth.register);
router.post('/password-reset/check', passwordResetCheckLimiter, validate(authPasswordResetCheck), auth.checkPasswordResetAccount);
router.post('/login', authLimiter, validate(authLogin), auth.login);
router.post('/firebase/login', authLimiter, validate(authFirebaseLogin), auth.firebaseLogin);
router.post('/google', authLimiter, validate(authGoogle), auth.googleLogin);
router.post('/admin/phone-login', adminPhoneAuthLimiter, validate(authAdminPhoneLogin), auth.adminPhoneLogin);
router.post('/phone/verify', authLimiter, protect, allowRoles('customer'), validate(authPhoneVerify), auth.verifyPhone);
router.post('/email/verify', authLimiter, protect, allowRoles('customer'), validate(authEmailVerify), auth.verifyEmail);
router.post('/admin/login', adminAuthLimiter, validate(authLogin), auth.adminLogin);
router.get('/me', protect, auth.me);
router.patch('/me', protect, validate(profileUpdate), auth.updateMe);
router.put('/me', protect, validate(profileUpdate), auth.updateMe);

module.exports = router;
