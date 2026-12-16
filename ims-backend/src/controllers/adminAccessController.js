const User = require('../models/User');
const AdminInvitation = require('../models/AdminInvitation');
const asyncHandler = require('../utils/asyncHandler');
const { isSuperAdmin, superAdminEmail } = require('../utils/adminAuthorization');
const {
  INVITATION_LIFETIME_MS,
  completeAdminInvitation,
  createInvitationToken,
  findInvitationByToken,
  hashInvitationToken,
} = require('../utils/adminInvitations');

const HISTORY_LIMIT = 50;

function activity(action, actor, note, at) {
  return {
    action,
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email,
    at,
    note,
  };
}

exports.requestAccess = asyncHandler(async (req, res) => {
  if (String(req.user.phone || '').trim().length < 7) {
    return res.status(400).json({ message: 'Add a phone number of at least 7 characters to your account before requesting administrator access' });
  }
  const reason = req.body.reason.trim();
  const now = new Date();
  const record = activity('requested', req.user, reason, now);
  const user = await User.findOneAndUpdate(
    {
      _id: req.user.id,
      role: 'customer',
      'adminAccess.status': { $nin: ['pending', 'approved'] },
    },
    {
      $set: {
        'adminAccess.status': 'pending',
        'adminAccess.reason': reason,
        'adminAccess.requestedAt': now,
        'adminAccess.reviewedAt': null,
        'adminAccess.reviewedBy': null,
        'adminAccess.reviewNote': '',
        'adminAccess.lastActivityAt': now,
      },
      $push: { 'adminAccess.history': { $each: [record], $slice: -HISTORY_LIMIT } },
    },
    { new: true, runValidators: true },
  );
  if (user) return res.status(201).json({ data: { status: 'pending' } });

  const current = await User.findById(req.user.id).select('role +adminAccess');
  if (current?.adminAccess?.status === 'pending') {
    return res.json({ data: { status: 'pending', alreadyPending: true } });
  }
  return res.status(409).json({ message: 'This account cannot request administrator access again' });
});

exports.overview = asyncHandler(async (_req, res) => {
  const [pendingUsers, admins, invitations, accessHistory] = await Promise.all([
    User.find({ 'adminAccess.status': 'pending' })
      .select('name email phone emailVerified createdAt role +adminAccess')
      .sort({ 'adminAccess.requestedAt': 1 }),
    User.find({ role: 'admin' })
      .select('name email phone emailVerified phoneVerified isActive createdAt role isSuperAdmin')
      .sort({ createdAt: 1 }),
    AdminInvitation.find()
      .select('email accessLevel status userId invitedBy expiresAt acceptedAt createdAt')
      .sort({ createdAt: -1 }),
    User.aggregate([
      { $match: { 'adminAccess.history.0': { $exists: true } } },
      { $unwind: '$adminAccess.history' },
      { $sort: { 'adminAccess.history.at': -1 } },
      { $limit: 100 },
      {
        $project: {
          _id: 0,
          targetName: '$name',
          targetEmail: '$email',
          action: { $concat: ['Administrator access ', '$adminAccess.history.action'] },
          actorName: '$adminAccess.history.actorName',
          actorEmail: '$adminAccess.history.actorEmail',
          at: '$adminAccess.history.at',
          note: '$adminAccess.history.note',
        },
      },
    ]),
  ]);

  res.json({
    data: {
      requests: pendingUsers.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        emailVerified: user.emailVerified,
        reason: user.adminAccess.reason,
        requestedAt: user.adminAccess.requestedAt,
      })),
      invitations: invitations.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        accessLevel: invitation.accessLevel || 'admin',
        status: invitation.status === 'pending' && !invitation.userId && invitation.expiresAt <= new Date() ? 'expired' : invitation.status,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        createdAt: invitation.createdAt,
      })),
      admins: admins.map((admin) => ({
        id: admin.id,
        name: admin.name,
        email: admin.email,
        phone: admin.phone,
        emailVerified: admin.emailVerified,
        phoneVerified: admin.phoneVerified,
        isActive: admin.isActive,
        isSuperAdmin: isSuperAdmin(admin),
        createdAt: admin.createdAt,
      })),
      activity: accessHistory,
    },
  });
});

exports.invitationDetails = asyncHandler(async (req, res) => {
  const invitation = await findInvitationByToken(req.body.token);
  if (!invitation) {
    return res.status(410).json({ message: 'This administrator invitation is invalid, expired, or has been revoked. Ask the administrator for a new link.' });
  }
  if (invitation.userId) {
    return res.status(409).json({ message: 'This invitation has already been used to create an account. Sign in and verify your email to finish setup.' });
  }
  res.json({ data: { email: invitation.email, accessLevel: invitation.accessLevel || 'admin', expiresAt: invitation.expiresAt } });
});

exports.createInvitation = asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase().trim();
  const accessLevel = req.body.accessLevel === 'superAdmin' ? 'superAdmin' : 'admin';
  if (email === superAdminEmail()) {
    return res.status(409).json({ message: 'The configured super administrator already has access' });
  }
  const existingUser = await User.findOne({ email }).select('email role isSuperAdmin isActive emailVerified phone');
  if (existingUser && !existingUser.isActive) {
    return res.status(409).json({ message: 'This account is inactive and cannot be invited' });
  }
  if (existingUser && !String(existingUser.phone || '').trim()) {
    return res.status(409).json({ message: 'This account needs a phone number on file before it can be invited. Ask them to verify a phone number, then try again.' });
  }
  if (existingUser?.role === 'admin') {
    if (accessLevel !== 'superAdmin' || isSuperAdmin(existingUser)) {
      return res.status(409).json({ message: 'This person already has administrator access' });
    }
    if (!existingUser.emailVerified) {
      return res.status(409).json({ message: 'This administrator must verify their email before receiving super administrator access' });
    }
    const promoted = await User.findOneAndUpdate(
      { _id: existingUser._id, role: 'admin', isActive: true, emailVerified: true, isSuperAdmin: { $ne: true } },
      { $set: { isSuperAdmin: true }, $inc: { tokenVersion: 1 } },
      { new: true, runValidators: true },
    );
    if (!promoted) return res.status(409).json({ message: 'This account changed before super administrator access could be granted' });
    return res.json({
      data: {
        accountExists: true,
        activated: true,
        accessLevel,
        message: 'Super administrator access granted. The administrator must sign in again.',
      },
    });
  }

  const now = new Date();
  let invitation = await AdminInvitation.findOne({ email });
  if (invitation?.status === 'pending' && invitation.expiresAt > now) {
    return res.status(409).json({ message: 'An active invitation already exists for this email' });
  }

  const token = createInvitationToken();
  const values = {
    email,
    accessLevel,
    tokenHash: hashInvitationToken(token),
    status: 'pending',
    invitedBy: req.user._id,
    userId: existingUser?._id || null,
    expiresAt: new Date(now.getTime() + INVITATION_LIFETIME_MS),
    acceptedAt: null,
  };
  if (invitation) {
    invitation = await AdminInvitation.findByIdAndUpdate(invitation._id, { $set: values }, { new: true, runValidators: true });
  } else {
    try {
      invitation = await AdminInvitation.create(values);
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'An invitation for this email was just created' });
      throw error;
    }
  }
  if (existingUser) {
    const promoted = await completeAdminInvitation(existingUser);
    return res.status(promoted ? 200 : 201).json({
      data: {
        invitation: {
          id: invitation.id,
          email: invitation.email,
          accessLevel,
          status: promoted ? 'accepted' : 'pending',
          expiresAt: invitation.expiresAt,
        },
        accountExists: true,
        activated: Boolean(promoted),
        message: promoted
          ? `The existing verified account is now a ${accessLevel === 'superAdmin' ? 'super administrator' : 'administrator'}. They will need to sign in again.`
          : `The existing account must verify its email before ${accessLevel === 'superAdmin' ? 'super administrator' : 'administrator'} access is activated.`,
      },
    });
  }
  res.status(201).json({
    data: {
      invitation: {
        id: invitation.id,
        email: invitation.email,
        accessLevel,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
      token,
    },
  });
});

exports.revokeInvitation = asyncHandler(async (req, res) => {
  const invitation = await AdminInvitation.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { $set: { status: 'revoked' } },
    { new: true },
  );
  if (!invitation) {
    return res.status(409).json({ message: 'This invitation is no longer pending' });
  }
  res.json({ data: { id: invitation.id, status: invitation.status } });
});

exports.updateAdminAccessLevel = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, role: 'admin' })
    .select('email role isSuperAdmin isActive emailVerified phone');
  if (!target) return res.status(404).json({ message: 'Administrator not found' });

  const promote = req.body.accessLevel === 'superAdmin';
  const currentlySuperAdmin = isSuperAdmin(target);
  if (promote === currentlySuperAdmin) {
    return res.status(409).json({ message: `This account is already a ${promote ? 'super administrator' : 'administrator'}` });
  }
  if (promote && (!target.isActive || !target.emailVerified || !String(target.phone || '').trim())) {
    return res.status(409).json({ message: 'An active administrator with a verified email and phone number is required for super administrator access' });
  }

  const superAdminFilter = {
    role: 'admin',
    isActive: true,
    $or: [
      { isSuperAdmin: true },
      { email: superAdminEmail(), isSuperAdmin: { $exists: false } },
    ],
  };
  if (!promote && await User.countDocuments(superAdminFilter) <= 1) {
    return res.status(409).json({ message: 'At least one active super administrator must remain' });
  }

  const targetFilter = { _id: target._id, role: 'admin', isActive: true };
  if (typeof target.isSuperAdmin === 'boolean') targetFilter.isSuperAdmin = target.isSuperAdmin;
  else targetFilter.isSuperAdmin = { $exists: false };
  const updated = await User.findOneAndUpdate(
    targetFilter,
    { $set: { isSuperAdmin: promote }, $inc: { tokenVersion: 1 } },
    { new: true, runValidators: true },
  );
  if (!updated) return res.status(409).json({ message: 'Administrator access changed before it could be updated' });

  if (!promote && await User.countDocuments(superAdminFilter) === 0) {
    const restored = await User.updateOne(
      { _id: updated._id, role: 'admin', isSuperAdmin: false },
      { $set: { isSuperAdmin: true }, $inc: { tokenVersion: 1 } },
    );
    if (restored.modifiedCount !== 1) throw new Error('Unable to restore the last super administrator');
    return res.status(409).json({ message: 'At least one active super administrator must remain' });
  }

  return res.json({
    data: {
      id: updated.id,
      role: updated.role,
      accessLevel: promote ? 'superAdmin' : 'admin',
      isSuperAdmin: isSuperAdmin(updated),
    },
  });
});

exports.reviewRequest = asyncHandler(async (req, res) => {
  const { action, reviewNote = '' } = req.body;
  const target = await User.findOne({ _id: req.params.id, role: 'customer' }).select('+adminAccess');
  if (!target) return res.status(404).json({ message: 'Administrator access request not found' });
  if (target.adminAccess?.status !== 'pending') {
    return res.status(409).json({ message: 'This administrator access request is no longer pending' });
  }
  if (action === 'approve' && !target.emailVerified) {
    return res.status(409).json({ message: 'The requester must verify their email before approval' });
  }

  const now = new Date();
  const status = action === 'approve' ? 'approved' : 'rejected';
  const record = activity(action === 'approve' ? 'approved' : 'rejected', req.user, reviewNote, now);
  const update = {
    $set: {
      role: action === 'approve' ? 'admin' : 'customer',
      isSuperAdmin: false,
      'adminAccess.status': status,
      'adminAccess.reviewedAt': now,
      'adminAccess.reviewedBy': req.user._id,
      'adminAccess.reviewNote': reviewNote,
      'adminAccess.lastActivityAt': now,
    },
    $push: { 'adminAccess.history': { $each: [record], $slice: -HISTORY_LIMIT } },
  };
  if (action === 'approve') update.$inc = { tokenVersion: 1 };
  const approved = await User.findOneAndUpdate(
    {
      _id: target._id,
      role: 'customer',
      'adminAccess.status': 'pending',
      ...(action === 'approve' ? { emailVerified: true } : {}),
    },
    update,
    { new: true, runValidators: true },
  );
  if (!approved) return res.status(409).json({ message: 'This request changed before it could be reviewed' });
  return res.json({ data: { id: approved.id, role: approved.role, status } });
});

exports.revokeAccess = asyncHandler(async (req, res) => {
  const target = await User.findOne({ _id: req.params.id, role: 'admin' }).select('+adminAccess');
  if (!target) return res.status(404).json({ message: 'Administrator not found' });
  if (isSuperAdmin(target)) {
    return res.status(400).json({ message: 'The configured super administrator cannot be removed here' });
  }

  const now = new Date();
  const note = 'Administrator access removed by a super administrator';
  const record = activity('revoked', req.user, note, now);
  const updated = await User.findOneAndUpdate(
    { _id: target._id, role: 'admin', email: { $ne: superAdminEmail() } },
    {
      $set: {
        role: 'customer',
        isSuperAdmin: false,
        'adminAccess.status': 'revoked',
        'adminAccess.reviewedAt': now,
        'adminAccess.reviewedBy': req.user._id,
        'adminAccess.reviewNote': note,
        'adminAccess.lastActivityAt': now,
      },
      $inc: { tokenVersion: 1 },
      $push: { 'adminAccess.history': { $each: [record], $slice: -HISTORY_LIMIT } },
    },
    { new: true, runValidators: true },
  );
  if (!updated) return res.status(409).json({ message: 'Administrator access changed before it could be removed' });
  return res.json({ data: { id: updated.id, role: updated.role, status: 'revoked' } });
});
