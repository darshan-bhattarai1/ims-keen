const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160, index: true },
  sku: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 64 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  brand: { type: String, enum: ['NK Gold', 'Action Flame'], required: true, index: true },
  unit: { type: String, trim: true, default: 'piece', maxlength: 30 },
  costPrice: { type: Number, required: true, min: 0 },
  sellingPrice: { type: Number, required: true, min: 0 },
  stock: { type: Number, default: 0, min: 0 },
  minStock: { type: Number, default: 0, min: 0 },
  minOrderQuantity: { type: Number, default: 1, min: 1 },
  availabilityStatus: { type: String, enum: ['in-stock', 'pre-order'], default: 'in-stock', index: true },
  imageUrl: { type: String, trim: true, default: '' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

productSchema.index({ name: 'text', sku: 'text', description: 'text' });

module.exports = mongoose.model('Product', productSchema);
