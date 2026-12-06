const mongoose = require('mongoose');

const purchaseOrderSchema = new mongoose.Schema({
  orderNumber: { type: String, unique: true, index: true },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  quantity: { type: Number, required: true, min: 1 },
  unitCost: { type: Number, required: true, min: 0 },
  totalCost: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['requested', 'accepted', 'delivered', 'cancelled'], default: 'requested', index: true },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  acceptedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
}, { timestamps: true });

purchaseOrderSchema.pre('validate', function setOrderNumber() {
  if (!this.orderNumber) this.orderNumber = `PO-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
});

module.exports = mongoose.model('PurchaseOrder', purchaseOrderSchema);
