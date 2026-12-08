const mongoose = require('mongoose');

const stockMovementSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  variantId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
  variantSku: { type: String, trim: true, maxlength: 64, default: '' },
  variantLabel: { type: String, trim: true, maxlength: 120, default: '' },
  type: { type: String, enum: ['purchase', 'sale', 'adjustment', 'return'], required: true },
  reason: { type: String, trim: true, maxlength: 120, default: '' },
  quantity: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, min: 0 },
  previousStock: { type: Number, required: true, min: 0 },
  newStock: { type: Number, required: true, min: 0 },
  note: { type: String, trim: true, maxlength: 500, default: '' },
  reference: { type: String, trim: true, maxlength: 100, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

module.exports = mongoose.model('StockMovement', stockMovementSchema);
