const { randomBytes } = require('node:crypto');
const User = require('../models/User');

function googleIdentity(profile) {
  const email = profile.emails?.find((entry) => entry.verified === true)?.value?.trim().toLowerCase();
  const googleId = profile.id;
  if (!email || !googleId || typeof googleId !== 'string') {
    const error = new Error('Google did not provide a verified email and account identifier');
    error.code = 'GOOGLE_IDENTITY_INVALID';
    throw error;
  }
  return {
    email,
    googleId,
    name: String(profile.displayName || email.split('@')[0]).trim().slice(0, 120),
  };
}

function googleAccountNotAllowed() {
  const error = new Error('This account cannot sign in using Google');
  error.code = 'GOOGLE_ACCOUNT_NOT_ALLOWED';
  return error;
}

async function saveGoogleLink(user, googleId) {
  if (!user.googleId) {
    if (!user.emailVerified) {
      user.password = randomBytes(32).toString('base64url');
    }
    user.googleId = googleId;
  }
  user.emailVerified = true;
  user.emailVerifiedAt ||= new Date();
  await user.save();
  return user;
}

async function findOrCreateGoogleCustomer(profile) {
  const identity = googleIdentity(profile);

  let user = await User.findOne({ googleId: identity.googleId }).select('+googleId');
  if (!user) user = await User.findOne({ email: identity.email }).select('+googleId');
  if (user) {
    if (!user.isActive || user.role !== 'customer') {
      throw googleAccountNotAllowed();
    }
    if (user.googleId && user.googleId !== identity.googleId) {
      const error = new Error('This email is already linked to another Google account');
      error.code = 'GOOGLE_ACCOUNT_LINK_CONFLICT';
      throw error;
    }
    return saveGoogleLink(user, identity.googleId);
  }

  try {
    return await User.create({
      name: identity.name,
      email: identity.email,
      googleId: identity.googleId,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      password: randomBytes(32).toString('base64url'),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    user = await User.findOne({ $or: [{ googleId: identity.googleId }, { email: identity.email }] }).select('+googleId');
    if (!user) throw error;
    if (!user.isActive || user.role !== 'customer') {
      throw googleAccountNotAllowed();
    }
    if (user.googleId && user.googleId !== identity.googleId) {
      const conflict = new Error('This email is already linked to another Google account');
      conflict.code = 'GOOGLE_ACCOUNT_LINK_CONFLICT';
      throw conflict;
    }
    return saveGoogleLink(user, identity.googleId);
  }
}

async function findGoogleAdmin(profile) {
  const identity = googleIdentity(profile);
  let user = await User.findOne({ googleId: identity.googleId }).select('+googleId');
  if (!user) user = await User.findOne({ email: identity.email }).select('+googleId');
  if (!user || !user.isActive || user.role !== 'admin') throw googleAccountNotAllowed();
  if (user.googleId && user.googleId !== identity.googleId) {
    const error = new Error('This email is already linked to another Google account');
    error.code = 'GOOGLE_ACCOUNT_LINK_CONFLICT';
    throw error;
  }
  return saveGoogleLink(user, identity.googleId);
}

module.exports = { findGoogleAdmin, findOrCreateGoogleCustomer };
