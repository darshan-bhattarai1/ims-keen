const jwt = require('jsonwebtoken');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');

const protect = asyncHandler(async (req, res, next) => {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  if (!token) return res.status(401).json({ message: 'Authentication required' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
  const user = await User.findById(payload.sub).select('+firebaseUid');
  if (!user || !user.isActive) return res.status(401).json({ message: 'Account is unavailable' });
  if (user.passwordChangedAt && (!Number.isInteger(payload.iat)
    || payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000))) {
    return res.status(401).json({ message: 'Password changed; sign in again' });
  }
  const tokenVersion = user.tokenVersion || 0;
  if (!Number.isSafeInteger(payload.tv) || payload.tv < 0
    || !Number.isSafeInteger(tokenVersion) || payload.tv !== tokenVersion) {
    return res.status(401).json({ message: 'Session invalidated; sign in again' });
  }
  req.user = user;
  next();
});

function requireVerifiedCustomer(req, res, next) {
  const developmentMode = ['development', 'test'].includes(process.env.NODE_ENV);
  const verificationRequired = process.env.REQUIRE_CUSTOMER_VERIFICATION === 'true'
    || (!developmentMode && process.env.REQUIRE_CUSTOMER_VERIFICATION !== 'false');
  if (!verificationRequired || !req.user || req.user.role !== 'customer') {
    return next();
  }
  if (!req.user.phoneVerified || !req.user.emailVerified) {
    return res.status(403).json({ message: 'Verify your phone number and email address before continuing' });
  }
  return next();
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action' });
    }
    return next();
  };
}

module.exports = { protect, allowRoles, requireVerifiedCustomer };
