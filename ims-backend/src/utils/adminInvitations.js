const { createHash, randomBytes } = require('node:crypto');
const AdminInvitation = require('../models/AdminInvitation');
const User = require('../models/User');

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

function createInvitationToken() {
  return randomBytes(32).toString('base64url');
}

function hashInvitationToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function findInvitationByToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  return AdminInvitation.findOne({
    tokenHash: hashInvitationToken(token),
    status: 'pending',
    expiresAt: { $gt: new Date() },
  });
}

async function completeAdminInvitation(user) {
  if (user?.role !== 'customer' || !user.emailVerified || !String(user.phone || '').trim()) return null;
  const now = new Date();
  const invitation = await AdminInvitation.findOne({
    userId: user._id,
    email: user.email,
    status: 'pending',
  });
  if (!invitation) return null;
  const isSuperAdmin = invitation.accessLevel === 'superAdmin';

  const promoted = await User.findOneAndUpdate(
    { _id: user._id, role: 'customer', emailVerified: true, phone: { $nin: ['', null] } },
    { $set: { role: 'admin', isSuperAdmin }, $inc: { tokenVersion: 1 } },
    { new: true, runValidators: true },
  );
  if (!promoted) return null;

  try {
    const accepted = await AdminInvitation.updateOne(
      { _id: invitation._id, userId: user._id, status: 'pending' },
      { $set: { status: 'accepted', acceptedAt: now } },
    );
    if (accepted.modifiedCount === 1) return promoted;
  } catch (error) {
    const rollback = await User.updateOne(
      { _id: user._id, role: 'admin' },
      { $set: { role: 'customer', isSuperAdmin: false }, $inc: { tokenVersion: 1 } },
    );
    if (rollback.modifiedCount !== 1) {
      console.error('Unable to roll back administrator invitation promotion:', error);
    }
    throw error;
  }

  const rollback = await User.updateOne(
    { _id: user._id, role: 'admin' },
    { $set: { role: 'customer', isSuperAdmin: false }, $inc: { tokenVersion: 1 } },
  );
  if (rollback.modifiedCount !== 1) {
    throw new Error('Administrator invitation changed while access was being granted');
  }
  return null;
}

module.exports = {
  INVITATION_LIFETIME_MS,
  completeAdminInvitation,
  createInvitationToken,
  findInvitationByToken,
  hashInvitationToken,
};
