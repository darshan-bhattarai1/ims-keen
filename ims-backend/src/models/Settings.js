const mongoose = require('mongoose');

const currencyRatesSchema = new mongoose.Schema({
  NPR: { type: Number, default: 1, min: 0 },
  INR: { type: Number, default: 0.625, min: 0 },
  USD: { type: Number, default: 0.0071, min: 0 },
  updatedAt: { type: Date, default: Date.now },
}, { _id: false });

const sponsoredAdSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, trim: true, maxlength: 300, default: '' },
  imageUrl: { type: String, required: true, trim: true, maxlength: 1000 },
  linkUrl: { type: String, trim: true, maxlength: 1000, default: '' },
});

const legalSectionSchema = new mongoose.Schema({
  heading: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, required: true, trim: true, maxlength: 6000 },
}, { _id: false });

const legalDocumentSchema = new mongoose.Schema({
  intro: { type: String, required: true, trim: true, maxlength: 1000 },
  sections: { type: [legalSectionSchema], required: true, default: [] },
}, { _id: false });

const settingsSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: 'store' },
  companyName: { type: String, default: 'NK Gupta Stores', trim: true, maxlength: 160 },
  phone: { type: String, default: '+977', trim: true, maxlength: 30 },
  address: { type: String, default: 'Pokhara, Nepal', trim: true, maxlength: 500 },
  currency: { type: String, default: 'NPR', enum: ['NPR'] },
  currencyRates: { type: currencyRatesSchema, default: () => ({}) },
  advertisedProducts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  advertisedProduct: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  sponsoredAds: { type: [sponsoredAdSchema], default: [] },
  brands: { type: String, default: 'NK Gold, Action Flame', trim: true, maxlength: 200 },
  businessHours: { type: String, default: 'Sunday-Friday, 09:00-18:00', trim: true, maxlength: 200 },
  legalDocuments: {
    privacyPolicy: { type: legalDocumentSchema, default: undefined },
    termsAndConditions: { type: legalDocumentSchema, default: undefined },
  },
  notifications: {
    lowStock: { type: Boolean, default: true },
    newOrders: { type: Boolean, default: true },
    payments: { type: Boolean, default: true },
  },
}, { timestamps: true });

module.exports = mongoose.model('Settings', settingsSchema);
