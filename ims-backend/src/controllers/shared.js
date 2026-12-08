const mongoose = require('mongoose');
const User = require('../models/User');
const Category = require('../models/Category');
const Product = require('../models/Product');
const StockMovement = require('../models/StockMovement');
const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Delivery = require('../models/Delivery');
const Feedback = require('../models/Feedback');
const Settings = require('../models/Settings');
const asyncHandler = require('../utils/asyncHandler');
const { sendPage, escapeRegex, pagination } = require('../utils/api');

const omitPassword = '-password -__v';
const adminRoles = ['admin'];

function validId(id) {
  return mongoose.isValidObjectId(id);
}

function netPaid(payments) {
  const paid = payments
    .filter((payment) => payment.kind !== 'refund' && ['completed', 'paid'].includes(payment.status))
    .reduce((sum, payment) => sum + payment.amount, 0);
  const refunded = payments
    .filter((payment) => payment.kind === 'refund')
    .reduce((sum, payment) => sum + payment.amount, 0);
  return Math.max(0, Math.round((paid - refunded) * 100) / 100);
}

function updatePaymentStatus(order, payments) {
  const hasRefund = payments.some((payment) => payment.kind === 'refund' || payment.status === 'refunded');
  order.paidAmount = netPaid(payments);
  order.paymentStatus = hasRefund && order.paidAmount === 0 ? 'refunded'
    : order.paidAmount >= order.total ? 'paid' : order.paidAmount > 0 ? 'partial' : 'unpaid';
}

module.exports = {
  mongoose,
  User,
  Category,
  Product,
  StockMovement,
  Order,
  Payment,
  Delivery,
  Feedback,
  Settings,
  asyncHandler,
  sendPage,
  escapeRegex,
  pagination,
  omitPassword,
  adminRoles,
  validId,
  netPaid,
  updatePaymentStatus,
};
