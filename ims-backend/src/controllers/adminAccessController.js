const User = require('../models/User');
const AdminActivity = require('../models/AdminActivity');
const asyncHandler = require('../utils/asyncHandler');
const { isSuperAdmin, superAdminEmail } = require('../utils/adminAuthorization');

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
  const [pendingUsers, admins, accessHistory, adminActivity] = await Promise.all([
    User.find({ 'adminAccess.status': 'pending' })
      .select('name email emailVerified createdAt role +adminAccess')
      .sort({ 'adminAccess.requestedAt': 1 }),
    User.find({ role: 'admin' })
      .select('name email isActive createdAt role')
      .sort({ createdAt: 1 }),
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
    AdminActivity.find().sort({ createdAt: -1 }).limit(100).lean(),
  ]);
  const activityItems = [
    ...accessHistory,
    ...adminActivity.map((item) => ({
      action: `${item.method} ${item.path}`,
      targetName: item.path,
      targetEmail: '',
      actorName: item.actorName,
      actorEmail: item.actorEmail,
      at: item.createdAt,
      note: `HTTP ${item.statusCode}`,
    })),
  ].sort((left, right) => new Date(right.at) - new Date(left.at)).slice(0, 100);

  res.json({
    data: {
      requests: pendingUsers.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        reason: user.adminAccess.reason,
        requestedAt: user.adminAccess.requestedAt,
      })),
      admins: admins.map((admin) => ({
        id: admin.id,
        name: admin.name,
        email: admin.email,
        isActive: admin.isActive,
        isSuperAdmin: isSuperAdmin(admin),
        createdAt: admin.createdAt,
      })),
      activity: activityItems,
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
