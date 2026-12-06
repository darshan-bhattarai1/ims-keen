const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authRegister, authLogin, profileUpdate } = require('../validation/schemas');

const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.post('/register', authLimiter, validate(authRegister), auth.register);
router.post('/login', authLimiter, validate(authLogin), auth.login);
router.get('/me', protect, auth.me);
router.patch('/me', protect, validate(profileUpdate), auth.updateMe);
router.put('/me', protect, validate(profileUpdate), auth.updateMe);

module.exports = router;
