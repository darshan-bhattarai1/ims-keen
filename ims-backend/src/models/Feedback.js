const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, trim: true, maxlength: 2000, default: '' },
  priceRating: { type: Number, min: 1, max: 5, default: null },
  deliveryTimeRating: { type: Number, min: 1, max: 5, default: null },
  status: { type: String, enum: ['pending', 'published', 'rejected', 'visible', 'hidden'], default: 'pending', index: true },
}, { timestamps: true });

module.exports = mongoose.model('Feedback', feedbackSchema);
