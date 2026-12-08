const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
  variantLabel: { type: String, trim: true, maxlength: 120, default: '' },
  name: { type: String, required: true },
  sku: { type: String, required: true },
  brand: { type: String, enum: ['NK Gold', 'Action Flame'], required: true },
  quantity: { type: Number, required: true, min: 1 },
  stockDeducted: { type: Number, min: 0, default: undefined },
  preOrderQuantity: { type: Number, min: 0, default: undefined },
  unitPrice: { type: Number, required: true, min: 0 },
  lineTotal: { type: Number, required: true, min: 0 },
}, { _id: false });

const timelineEventSchema = new mongoose.Schema({
  status: { type: String, required: true, maxlength: 40 },
  note: { type: String, trim: true, maxlength: 240, default: '' },
  createdAt: { type: Date, default: Date.now },
}, { _id: false });

const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, unique: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: { type: [orderItemSchema], validate: [(items) => items.length > 0, 'Order must contain at least one item'] },
  subtotal: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  tax: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'], default: 'pending', index: true },
  paymentStatus: { type: String, enum: ['unpaid', 'partial', 'paid', 'refunded'], default: 'unpaid' },
  paidAmount: { type: Number, min: 0, default: 0 },
  paymentMethod: { type: String, enum: ['cod', 'online'], default: 'cod' },
  shippingAddress: { type: String, trim: true, maxlength: 500, default: '' },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  timeline: { type: [timelineEventSchema], default: [] },
}, { timestamps: true });

orderSchema.pre('validate', function assignOrderNumber() {
  if (!this.orderNumber) this.orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  if (this.isNew && this.timeline.length === 0) this.timeline.push({ status: this.status || 'pending' });
});

module.exports = mongoose.model('Order', orderSchema);
