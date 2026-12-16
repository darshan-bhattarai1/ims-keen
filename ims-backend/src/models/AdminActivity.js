const mongoose = require('mongoose');

const adminActivitySchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  actorName: { type: String, trim: true, maxlength: 120, required: true },
  actorEmail: { type: String, trim: true, maxlength: 254, required: true },
  method: { type: String, enum: ['POST', 'PUT', 'PATCH', 'DELETE'], required: true },
  path: { type: String, trim: true, maxlength: 500, required: true },
  statusCode: { type: Number, min: 200, max: 599, required: true },
  createdAt: { type: Date, default: Date.now, expires: 31536000 },
});

adminActivitySchema.index({ createdAt: -1 });

module.exports = mongoose.model('AdminActivity', adminActivitySchema);
