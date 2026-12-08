const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  bannerImage: { type: String, trim: true, maxlength: 1000, default: '' },
  startsAt: { type: Date, required: true, index: true },
  endsAt: { type: Date, required: true, index: true },
  percentDiscount: { type: Number, min: 0, max: 100, default: null },
  products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true }],
  isActive: { type: Boolean, default: true, index: true },
}, { timestamps: true });

campaignSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });

module.exports = mongoose.model('Campaign', campaignSchema);
