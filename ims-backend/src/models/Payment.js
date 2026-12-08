const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true, min: 0.01 },
  kind: { type: String, enum: ['payment', 'refund'], default: 'payment', index: true },
  method: { type: String, enum: ['cod', 'online', 'cash', 'card', 'bank_transfer', 'esewa', 'khalti', 'other'], required: true },
  status: { type: String, enum: ['pending', 'completed', 'paid', 'failed', 'refunded'], default: 'pending', index: true },
  transactionId: { type: String, trim: true, maxlength: 120, default: '' },
  paidAt: { type: Date, default: null },
}, { timestamps: true });

paymentSchema.index(
  { method: 1, transactionId: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionId: { $type: 'string', $gt: '' } },
    name: 'unique_payment_method_transaction_id',
  },
);

module.exports = mongoose.model('Payment', paymentSchema);
