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

function updatePaymentStatus(order, payments) {
  const paid = payments
    .filter((payment) => ['completed', 'paid'].includes(payment.status))
    .reduce((sum, payment) => sum + payment.amount, 0);
  order.paymentStatus = paid >= order.total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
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
  updatePaymentStatus,
};
