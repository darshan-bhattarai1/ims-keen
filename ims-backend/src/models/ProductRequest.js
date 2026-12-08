const mongoose = require('mongoose');

const productRequestSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  quantity: { type: Number, required: true, min: 1, max: 10000 },
  targetPrice: { type: Number, min: 0, default: null },
  status: { type: String, enum: ['new', 'reviewing', 'fulfilled', 'rejected'], default: 'new', index: true },
  adminNote: { type: String, trim: true, maxlength: 1000, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('ProductRequest', productRequestSchema);
