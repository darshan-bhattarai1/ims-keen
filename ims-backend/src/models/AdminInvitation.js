const mongoose = require('mongoose');

const adminInvitationSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
  accessLevel: { type: String, enum: ['admin', 'superAdmin'], default: 'admin' },
  tokenHash: { type: String, required: true, unique: true, select: false },
  status: { type: String, enum: ['pending', 'accepted', 'revoked'], default: 'pending', index: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  expiresAt: { type: Date, required: true, index: true },
  acceptedAt: { type: Date, default: null },
}, { timestamps: true });

adminInvitationSchema.index({ email: 1 }, { unique: true });
adminInvitationSchema.index({ status: 1, expiresAt: 1 });

module.exports = mongoose.model('AdminInvitation', adminInvitationSchema);
