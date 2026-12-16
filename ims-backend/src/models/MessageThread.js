const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['admin', 'customer'], required: true },
  body: { type: String, required: true, trim: true, maxlength: 2000 },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  imageUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const messageThreadSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  messages: { type: [messageSchema], default: [] },
  adminReadAt: { type: Date, default: () => new Date(0) },
}, { timestamps: true });

module.exports = mongoose.model('MessageThread', messageThreadSchema);
