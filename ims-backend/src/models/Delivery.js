const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
  recipientName: { type: String, required: true, trim: true, maxlength: 120 },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  address: { type: String, required: true, trim: true, maxlength: 500 },
  city: { type: String, trim: true, default: 'Pokhara', maxlength: 100 },
  trackingNumber: { type: String, trim: true, maxlength: 100, default: '' },
  status: { type: String, enum: ['pending', 'packed', 'in_transit', 'delivered', 'failed', 'returned'], default: 'pending', index: true },
  estimatedDelivery: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('Delivery', deliverySchema);
