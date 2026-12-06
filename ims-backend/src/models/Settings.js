const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'store' },
  companyName: { type: String, default: 'NK Gupta Stores', trim: true, maxlength: 160 },
  phone: { type: String, default: '+977', trim: true, maxlength: 30 },
  address: { type: String, default: 'Pokhara, Nepal', trim: true, maxlength: 500 },
  currency: { type: String, default: 'NPR', enum: ['NPR'] },
  brands: { type: String, default: 'NK Gold, Action Flame', trim: true, maxlength: 200 },
  businessHours: { type: String, default: 'Sunday-Friday, 09:00-18:00', trim: true, maxlength: 200 },
  notifications: {
    lowStock: { type: Boolean, default: true },
    newOrders: { type: Boolean, default: true },
    payments: { type: Boolean, default: true },
  },
}, { timestamps: true });

module.exports = mongoose.model('Settings', settingsSchema);
