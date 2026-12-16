const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const passport = require('passport');
const User = require('../models/User');
const AdminInvitation = require('../models/AdminInvitation');
const asyncHandler = require('../utils/asyncHandler');
const { googleOAuthConfigured } = require('../config/passport');
const { isSuperAdmin } = require('../utils/adminAuthorization');
const { completeAdminInvitation, findInvitationByToken } = require('../utils/adminInvitations');
const {
  verifyFirebasePhoneIdToken,
  verifyFirebaseEmailIdToken,
  verifyFirebaseEmailPassword,
  InvalidFirebaseTokenError,
  InvalidFirebaseCredentialsError,
  FirebasePasswordVerificationUnavailableError,
  FirebaseCertificatesUnavailableError,
} = require('../services/firebasePhoneAuthService');

const DUMMY_PASSWORD_HASH = '$2a$12$dQQQVtoomBPXa6DKWQzIeuekSGDVyve74RE8EjxISkNmyjrDr4QKa';
const normalizePhone = (phone) => String(phone || '').replace(/\D/g, '');
const canonicalPhone = (phone) => {
  const digits = normalizePhone(phone);
  return digits.length === 10 && digits.startsWith('9') ? `977${digits}` : digits;
};

function tokenFor(user) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  return jwt.sign({ sub: user.id, role: user.role, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    algorithm: 'HS256',
  });
}

function issueToken(res, user) {
  const token = tokenFor(user);
  if (user.role === 'customer') {
    const production = process.env.NODE_ENV === 'production';
    res.cookie('ims.customer.session', token, {
      httpOnly: true,
      secure: production,
      sameSite: production ? 'none' : 'lax',
      path: '/api',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
  return token;
}

exports.logout = asyncHandler(async (_req, res) => {
  const production = process.env.NODE_ENV === 'production';
  res.clearCookie('ims.customer.session', {
    httpOnly: true,
    secure: production,
    sameSite: production ? 'none' : 'lax',
    path: '/api',
  });
  res.status(204).end();
});

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, phone, adminInviteToken } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: 'Name, email and password are required' });
  if (String(password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
  const normalizedEmail = String(email).toLowerCase().trim();
  let invitation = null;
  if (adminInviteToken) {
    invitation = await findInvitationByToken(adminInviteToken);
    if (!invitation) return res.status(410).json({ message: 'This administrator invitation is invalid, expired, or has been revoked. Ask the administrator for a new link.' });
    if (invitation.email !== normalizedEmail) return res.status(400).json({ message: 'Use the email address this administrator invitation was sent to' });
    if (invitation.userId) return res.status(409).json({ message: 'This invitation has already been used to create an account. Sign in and verify your email to finish setup.' });
    if (!String(phone || '').trim()) return res.status(400).json({ message: 'A phone number is required to complete an administrator invitation' });
  } else {
    const activeInvitation = await AdminInvitation.exists({
      email: normalizedEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    });
    if (activeInvitation) return res.status(409).json({ message: 'Use the administrator invitation link to create this account' });
  }

  const invitedUserId = invitation ? new mongoose.Types.ObjectId() : null;
  if (invitation) {
    const claimed = await AdminInvitation.findOneAndUpdate(
      { _id: invitation._id, status: 'pending', userId: null, expiresAt: { $gt: new Date() } },
      { $set: { userId: invitedUserId } },
      { new: true },
    );
    if (!claimed) return res.status(409).json({ message: 'This invitation has already been used or is no longer active' });
  }

  let user;
  try {
    user = await User.create({
      ...(invitedUserId ? { _id: invitedUserId } : {}),
      name,
      email: normalizedEmail,
      password,
      phone,
      role: 'customer',
    });
  } catch (error) {
    if (invitation) {
      const released = await AdminInvitation.updateOne(
        { _id: invitation._id, userId: invitedUserId, status: 'pending' },
        { $set: { userId: null } },
      );
      if (released.modifiedCount !== 1) console.error('Unable to release administrator invitation after registration failed:', error);
    }
    throw error;
  }
  res.status(201).json({ data: user, token: issueToken(res, user) });
});

async function authenticate(req, res, role) {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user) {
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    return res.status(401).json({ message: 'This email address is not registered. Create an account first.' });
  }
  const passwordMatches = await user.comparePassword(password);
  if (!user.isActive || !passwordMatches || user.role !== role) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  res.json({ data: user, token: issueToken(res, user) });
}

exports.login = asyncHandler(async (req, res) => authenticate(req, res, 'customer'));
exports.adminLogin = asyncHandler(async (req, res) => authenticate(req, res, 'admin'));

exports.checkAdminPhone = asyncHandler(async (req, res) => {
  const requestedPhone = canonicalPhone(req.body.phone);
  const users = await User.find({
    role: { $in: ['admin', 'customer'] },
    isActive: true,
    phone: { $nin: ['', null] },
  }).select('role phone');
  const adminMatch = users.find((user) => user.role === 'admin' && canonicalPhone(user.phone) === requestedPhone);
  if (adminMatch) return res.json({ data: { registered: true } });
  const customerMatch = users.some((user) => user.role === 'customer' && canonicalPhone(user.phone) === requestedPhone);
  if (customerMatch) {
    return res.status(403).json({ message: 'This number belongs to a customer account. Use customer sign-in instead.' });
  }
  return res.status(404).json({ message: "This phone number isn't registered." });
});

exports.adminPhoneLogin = asyncHandler(async (req, res) => {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) return res.status(503).json({ message: 'Phone sign-in is not configured' });

  let identity;
  try {
    identity = await verifyFirebasePhoneIdToken(req.body.firebaseIdToken, projectId);
  } catch (error) {
    if (error instanceof InvalidFirebaseTokenError) {
      return res.status(401).json({ message: 'Invalid phone number or verification code' });
    }
    if (error instanceof FirebaseCertificatesUnavailableError) {
      return res.status(503).json({ message: 'Phone sign-in is temporarily unavailable' });
    }
    throw error;
  }

  const phone = canonicalPhone(identity.phoneNumber);
  const admins = await User.find({ role: 'admin', isActive: true, phone: { $nin: ['', null] } });
  const matches = admins.filter((admin) => canonicalPhone(admin.phone) === phone);
  if (matches.length !== 1) {
    return res.status(401).json({ message: 'Invalid phone number or verification code' });
  }
  res.json({ data: matches[0], token: issueToken(res, matches[0]) });
});

exports.checkPasswordResetAccount = asyncHandler(async (_req, res) => {
  // Always return a uniform response to prevent role/email enumeration.
  res.json({
    data: {
      accepted: true,
      message: 'If an active account exists for that email, a password reset link will be sent shortly.',
    },
  });
});

exports.firebaseLogin = asyncHandler(async (req, res) => {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  if (!projectId || !apiKey) return res.status(503).json({ message: 'Firebase sign-in is not configured' });

  let identity;
  try {
    identity = await verifyFirebaseEmailIdToken(req.body.firebaseIdToken, projectId, { maxAuthAgeSeconds: 300 });
  } catch (error) {
    if (error instanceof InvalidFirebaseTokenError) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (error instanceof FirebaseCertificatesUnavailableError) {
      return res.status(503).json({ message: 'Firebase sign-in is temporarily unavailable' });
    }
    throw error;
  }

  try {
    await verifyFirebaseEmailPassword(identity.email, req.body.password, identity.uid, apiKey);
  } catch (error) {
    if (error instanceof InvalidFirebaseCredentialsError) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (error instanceof FirebasePasswordVerificationUnavailableError) {
      return res.status(503).json({ message: 'Firebase sign-in is temporarily unavailable' });
    }
    throw error;
  }

  let user = await User.findOne({ firebaseUid: identity.uid }).select('+password +firebaseUid');
  if (!user) user = await User.findOne({ email: identity.email }).select('+password +firebaseUid');
  const expectedRole = req.body.role || 'customer';
  if (!user || !user.isActive || user.role !== expectedRole || user.email !== identity.email
    || (user.firebaseUid && user.firebaseUid !== identity.uid)) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  const isNewFirebaseLink = !user.firebaseUid;
  if (isNewFirebaseLink) user.firebaseUid = identity.uid;
  const passwordMatches = await user.comparePassword(req.body.password);
  if (!passwordMatches) user.password = req.body.password;
  else if (isNewFirebaseLink) {
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  user.emailVerified = true;
  user.emailVerifiedAt ||= new Date();
  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) return res.status(401).json({ message: 'Invalid email or password' });
    throw error;
  }
  user = await completeAdminInvitation(user) || user;
  res.json({ data: user, token: issueToken(res, user) });
});

function frontendOrigin() {
  return (process.env.CLIENT_ORIGIN || 'http://localhost:5180').split(',')[0].trim();
}

function localReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/shop';
  try {
    const url = new URL(value, 'https://store.invalid');
    return url.origin === 'https://store.invalid' ? `${url.pathname}${url.search}${url.hash}` : '/shop';
  } catch {
    return '/shop';
  }
}

function googleLoginPath(role) {
  return role === 'admin' ? '/admin/login' : '/login';
}

exports.startGoogleLogin = (req, res, next) => {
  const role = req.query.role === undefined ? 'customer' : req.query.role;
  if (role !== 'customer' && role !== 'admin') {
    return res.status(400).json({ message: 'Choose a valid account type for Google sign-in' });
  }
  const signInUrl = `${frontendOrigin()}${googleLoginPath(role)}`;
  if (!googleOAuthConfigured()) return res.redirect(303, `${signInUrl}?googleError=1`);
  if (req.query.consent !== '1' || req.query.adult !== '1') {
    return res.status(400).json({ message: 'Please accept the store policies and confirm your age before continuing' });
  }
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.googleRole = role;
    req.session.googleReturnTo = localReturnPath(req.query.returnTo || (role === 'admin' ? '/admin' : '/shop'));
    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      passport.authenticate('google', { session: false, prompt: 'select_account' })(req, res, next);
    });
  });
};

exports.finishGoogleLogin = (req, res, next) => {
  const role = req.session?.googleRole;
  const signInUrl = `${frontendOrigin()}${googleLoginPath(role)}`;
  if ((role !== 'customer' && role !== 'admin') || !req.user || req.user.role !== role || !req.user.isActive) {
    return res.redirect(303, `${signInUrl}?googleError=account`);
  }
  req.session.googleUserId = req.user.id;
  req.session.save((error) => {
    if (error) return next(error);
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(303, `${frontendOrigin()}/auth/google/callback?role=${role}`);
  });
};

exports.exchangeGoogleLogin = asyncHandler(async (req, res, next) => {
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5180').split(',').map((origin) => origin.trim());
  if (!allowedOrigins.includes(req.get('origin'))) {
    return res.status(403).json({ message: 'Google sign-in exchange origin is not allowed' });
  }
  const userId = req.session?.googleUserId;
  const role = req.session?.googleRole;
  const returnTo = localReturnPath(req.session?.googleReturnTo);
  if (!userId || (role !== 'customer' && role !== 'admin')) {
    return res.status(401).json({ message: 'Google sign-in session has expired; please try again' });
  }
  const user = await User.findById(userId);
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('ims.oauth.sid', {
      path: '/api/auth',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    });
    if (!user || !user.isActive || user.role !== role) {
      return res.status(401).json({ message: 'This account cannot sign in using Google' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ data: user, token: issueToken(res, user), returnTo });
  });
});

exports.verifyPhone = asyncHandler(async (req, res) => {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) return res.status(503).json({ message: 'Phone verification is not configured' });

  let identity;
  try {
    identity = await verifyFirebasePhoneIdToken(req.body.firebaseIdToken, projectId);
  } catch (error) {
    if (error instanceof InvalidFirebaseTokenError) {
      return res.status(400).json({ message: 'Phone verification failed. Please request a new code.' });
    }
    if (error instanceof FirebaseCertificatesUnavailableError) {
      return res.status(503).json({ message: 'Phone verification is temporarily unavailable' });
    }
    throw error;
  }

  const normalized = normalizePhone(identity.phoneNumber);
  const existingPhoneUsers = await User.find({
    _id: { $ne: req.user.id },
    phoneVerified: true,
    phone: { $nin: ['', null] },
  }).select('_id phone');
  if (existingPhoneUsers.some((candidate) => normalizePhone(candidate.phone) === normalized)) {
    return res.status(409).json({ message: 'This phone number is already verified on another account' });
  }

  req.user.phone = identity.phoneNumber;
  req.user.phoneVerified = true;
  req.user.phoneVerifiedAt = new Date();
  await req.user.save();
  res.json({ data: req.user });
});

exports.verifyEmail = asyncHandler(async (req, res) => {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) return res.status(503).json({ message: 'Email verification is not configured' });

  let identity;
  try {
    identity = await verifyFirebaseEmailIdToken(req.body.firebaseIdToken, projectId);
  } catch (error) {
    if (error instanceof InvalidFirebaseTokenError) {
      return res.status(400).json({ message: 'Email verification failed. Refresh the verification status and try again.' });
    }
    if (error instanceof FirebaseCertificatesUnavailableError) {
      return res.status(503).json({ message: 'Email verification is temporarily unavailable' });
    }
    throw error;
  }

  if (identity.email !== req.user.email) {
    return res.status(400).json({ message: 'The verified Firebase email does not match this account' });
  }
  if (req.user.firebaseUid && req.user.firebaseUid !== identity.uid) {
    return res.status(409).json({ message: 'This account is linked to a different Firebase identity' });
  }
  if (!req.user.firebaseUid) {
    const linkedUser = await User.findOne({ firebaseUid: identity.uid, _id: { $ne: req.user.id } }).select('_id');
    if (linkedUser) return res.status(409).json({ message: 'This Firebase identity is already linked to another account' });
    req.user.firebaseUid = identity.uid;
    req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
  }

  req.user.emailVerified = true;
  req.user.emailVerifiedAt = new Date();
  try {
    await req.user.save();
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This Firebase identity is already linked to another account' });
    throw error;
  }
  const user = await completeAdminInvitation(req.user) || req.user;
  res.json({ data: user, token: issueToken(res, user) });
});

exports.me = asyncHandler(async (req, res) => res.json({ data: req.user }));

exports.updateMe = asyncHandler(async (req, res) => {
  if (req.body.phone !== undefined && req.body.phone !== req.user.phone) {
    return res.status(400).json({ message: 'Phone number changes must be verified by SMS' });
  }
  const allowed = ['name', 'phone', 'address'];
  for (const key of allowed) if (req.body[key] !== undefined) req.user[key] = req.body[key];
  const changingCredentials = req.body.email !== undefined || req.body.password !== undefined;
  if (req.user.firebaseUid && req.body.password !== undefined) {
    return res.status(400).json({ message: 'Change this account password through Firebase password recovery' });
  }
  if (changingCredentials) {
    const userWithPassword = await User.findById(req.user.id).select('+password');
    if (!userWithPassword || !(await userWithPassword.comparePassword(req.body.currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
  }
  if (req.body.email !== undefined) {
    const nextEmail = String(req.body.email).toLowerCase().trim();
    if (nextEmail !== req.user.email) {
      if (req.user.role === 'admin' && typeof req.user.isSuperAdmin !== 'boolean' && isSuperAdmin(req.user)) {
        req.user.isSuperAdmin = true;
      }
      req.user.email = nextEmail;
      req.user.emailVerified = false;
      req.user.emailVerifiedAt = null;
      req.user.googleId = undefined;
      req.user.firebaseUid = undefined;
    }
  }
  if (req.body.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    req.user.password = req.body.password;
  }
  await req.user.save();
  res.json({ data: req.user });
});
