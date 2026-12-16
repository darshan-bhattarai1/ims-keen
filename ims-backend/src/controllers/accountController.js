const { User, Order, Product, asyncHandler, sendPage, updatePaymentStatus } = require('./shared');
const Notification = require('../models/Notification');
const MessageThread = require('../models/MessageThread');
const ReturnRequest = require('../models/ReturnRequest');
const ProductRequest = require('../models/ProductRequest');
const Payment = require('../models/Payment');
const auth = require('./authController');
const { pagination } = require('../utils/api');

const MAX_THREAD_MESSAGES = 100;
const MESSAGE_PRODUCT_FIELDS = 'name sku imageUrl images sellingPrice isActive status';
const CUSTOMER_MESSAGE_FIELDS = 'name email phone phoneVerified addresses createdAt';

async function validateMessageProduct(productId, res) {
  if (!productId) return true;
  const product = await Product.exists({ _id: productId, isActive: true, status: 'active' });
  if (product) return true;
  res.status(404).json({ message: 'Product not found or unavailable' });
  return false;
}

exports.getProfile = asyncHandler(async (req, res) => res.json({ data: req.user }));
exports.updateProfile = auth.updateMe;

exports.listAddresses = asyncHandler(async (req, res) => res.json({ data: req.user.addresses }));

exports.addAddress = asyncHandler(async (req, res) => {
  if (req.user.addresses.length >= 20) return res.status(400).json({ message: 'A maximum of 20 addresses is allowed' });
  const address = { ...req.body, isDefault: Boolean(req.body.isDefault) || req.user.addresses.length === 0 };
  if (address.isDefault) req.user.addresses.forEach((item) => { item.isDefault = false; });
  req.user.addresses.push(address);
  await req.user.save();
  res.status(201).json({ data: req.user.addresses.at(-1) });
});

exports.updateAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) return res.status(404).json({ message: 'Address not found' });
  if (req.body.isDefault) req.user.addresses.forEach((item) => { item.isDefault = false; });
  Object.assign(address, req.body);
  await req.user.save();
  res.json({ data: address });
});

exports.deleteAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) return res.status(404).json({ message: 'Address not found' });
  const wasDefault = address.isDefault;
  address.deleteOne();
  if (wasDefault && req.user.addresses.length) req.user.addresses[0].isDefault = true;
  await req.user.save();
  res.json({ message: 'Address deleted' });
});

exports.setDefaultAddress = asyncHandler(async (req, res) => {
  const address = req.user.addresses.id(req.params.id);
  if (!address) return res.status(404).json({ message: 'Address not found' });
  req.user.addresses.forEach((item) => { item.isDefault = String(item.id) === String(address.id); });
  await req.user.save();
  res.json({ data: address });
});

exports.listWishlist = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).populate({
    path: 'wishlist',
    match: { isActive: true },
    select: '-costPrice -variants.costPrice',
    populate: { path: 'category', select: 'name' },
  });
  res.json({ data: user.wishlist });
});

exports.addWishlist = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.body.productId, isActive: true }).select('_id');
  if (!product) return res.status(404).json({ message: 'Product not found' });
  await User.updateOne({ _id: req.user.id }, { $addToSet: { wishlist: product.id } });
  res.status(201).json({ message: 'Product added to wishlist' });
});

exports.removeWishlist = asyncHandler(async (req, res) => {
  await User.updateOne({ _id: req.user.id }, { $pull: { wishlist: req.params.productId } });
  res.json({ message: 'Product removed from wishlist' });
});

exports.listRecentlyViewed = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).populate({
    path: 'recentlyViewed',
    match: { isActive: true },
    select: '-costPrice -variants.costPrice',
    populate: { path: 'category', select: 'name' },
  });
  res.json({ data: user.recentlyViewed });
});

exports.addRecentlyViewed = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.productId, isActive: true }).select('_id');
  if (!product) return res.status(404).json({ message: 'Product not found' });
  await User.updateOne({ _id: req.user.id }, [
    { $set: { recentlyViewed: { $slice: [{ $concatArrays: [[product._id], { $filter: { input: { $ifNull: ['$recentlyViewed', []] }, as: 'id', cond: { $ne: ['$$id', product._id] } } }] }, 20] } } },
  ]);
  res.status(201).json({ message: 'Recently viewed product recorded' });
});

exports.listNotifications = asyncHandler(async (req, res) => {
  const rows = await Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(100);
  res.json({ data: rows, unreadCount: rows.filter((row) => !row.readAt).length });
});

exports.markNotificationRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { $set: { readAt: new Date() } },
    { new: true },
  );
  if (!notification) return res.status(404).json({ message: 'Notification not found' });
  res.json({ data: notification });
});

async function customerThread(customerId) {
  return MessageThread.findOneAndUpdate(
    { customer: customerId },
    { $setOnInsert: { customer: customerId } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
}

exports.getMessages = asyncHandler(async (req, res) => {
  const thread = await customerThread(req.user.id);
  thread.messages = thread.messages.slice(-MAX_THREAD_MESSAGES);
  await thread.populate('messages.product', MESSAGE_PRODUCT_FIELDS);
  res.json({ data: thread });
});

exports.sendMessage = asyncHandler(async (req, res) => {
  if (!await validateMessageProduct(req.body.productId, res)) return;
  const thread = await customerThread(req.user.id);
  const updated = await MessageThread.findOneAndUpdate(
    { _id: thread.id },
    { $push: { messages: { $each: [{ author: req.user.id, role: 'customer', body: req.body.body, product: req.body.productId, imageUrl: req.body.imageUrl }], $slice: -MAX_THREAD_MESSAGES } } },
    { new: true, runValidators: true },
  );
  await updated.populate('messages.product', MESSAGE_PRODUCT_FIELDS);
  res.status(201).json({ data: updated });
});

exports.adminListMessages = asyncHandler(async (_req, res) => {
  const threads = await MessageThread.find({}, { messages: { $slice: -MAX_THREAD_MESSAGES } })
    .populate('customer', CUSTOMER_MESSAGE_FIELDS)
    .populate('messages.product', MESSAGE_PRODUCT_FIELDS)
    .sort({ updatedAt: -1 }).limit(200);
  res.json({ data: threads });
});

exports.adminUnreadMessageCount = asyncHandler(async (_req, res) => {
  const threads = await MessageThread.find({}, { adminReadAt: 1, messages: { $slice: -1 } }).lean();
  const unreadCount = threads.filter((thread) => {
    const lastMessage = thread.messages?.at(-1);
    return lastMessage?.role === 'customer'
      && new Date(lastMessage.createdAt).getTime() > new Date(thread.adminReadAt || 0).getTime();
  }).length;
  res.json({ unreadCount });
});

exports.adminMarkMessageRead = asyncHandler(async (req, res) => {
  const thread = await MessageThread.findByIdAndUpdate(
    req.params.id,
    { $set: { adminReadAt: new Date() } },
    { new: true },
  ).populate('customer', CUSTOMER_MESSAGE_FIELDS)
    .populate('messages.product', MESSAGE_PRODUCT_FIELDS);
  if (!thread) return res.status(404).json({ message: 'Conversation not found' });
  res.json({ data: thread });
});

exports.adminMessageCustomerHistory = asyncHandler(async (req, res) => {
  const thread = await MessageThread.findById(req.params.id).select('customer');
  if (!thread) return res.status(404).json({ message: 'Conversation not found' });
  const { page, limit, skip } = pagination(req.query);
  const filter = { customer: thread.customer };
  const [customer, orders, orderCount, returns, returnCount, productRequests, productRequestCount] = await Promise.all([
    User.findById(thread.customer).select(CUSTOMER_MESSAGE_FIELDS),
    Order.find(filter).select('orderNumber createdAt status paymentStatus total items')
      .populate('items.product', 'name sku imageUrl').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
    ReturnRequest.find(filter).select('order productName variantLabel quantity reason status createdAt')
      .populate('order', 'orderNumber').sort({ createdAt: -1 }).skip(skip).limit(limit),
    ReturnRequest.countDocuments(filter),
    ProductRequest.find(filter).select('name description quantity targetPrice status createdAt')
      .sort({ createdAt: -1 }).skip(skip).limit(limit),
    ProductRequest.countDocuments(filter),
  ]);
  if (!customer) return res.status(404).json({ message: 'Customer not found' });
  const total = Math.max(orderCount, returnCount, productRequestCount);
  res.json({
    data: { customer, orders, returns, productRequests },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

exports.adminReply = asyncHandler(async (req, res) => {
  if (!await validateMessageProduct(req.body.productId, res)) return;
  const thread = await MessageThread.findOneAndUpdate(
    { _id: req.params.id },
    {
      $set: { adminReadAt: new Date() },
      $push: { messages: { $each: [{ author: req.user.id, role: 'admin', body: req.body.body, product: req.body.productId, imageUrl: req.body.imageUrl }], $slice: -MAX_THREAD_MESSAGES } },
    },
    { new: true, runValidators: true },
  ).populate('customer', CUSTOMER_MESSAGE_FIELDS)
    .populate('messages.product', MESSAGE_PRODUCT_FIELDS);
  if (!thread) return res.status(404).json({ message: 'Conversation not found' });
  await Notification.create({
    user: thread.customer,
    type: 'message',
    message: 'The store replied to your message',
    resourceId: thread.id,
  });
  res.status(201).json({ data: thread });
});

exports.listReturns = asyncHandler(async (req, res) => {
  const rows = await ReturnRequest.find({ customer: req.user.id }).sort({ createdAt: -1 }).limit(100).populate('order', 'orderNumber status');
  res.json({ data: rows });
});

exports.createReturn = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.body.order, customer: req.user.id, status: 'delivered' });
  if (!order) return res.status(404).json({ message: 'Delivered order not found' });
  const line = order.items.find((item) => String(item.product) === String(req.body.product)
    && String(item.variantId || '') === String(req.body.variantId || ''));
  if (!line || req.body.quantity > line.quantity) return res.status(400).json({ message: 'Requested item or quantity is not in this order' });
  if (order.items.some((item) => String(item.product) === String(req.body.product) && item.variantId)
    && !req.body.variantId) return res.status(400).json({ message: 'A variant is required for this order item' });
  const requested = await ReturnRequest.aggregate([
    { $match: { order: order._id, product: line.product, variantId: line.variantId || null, status: { $in: ['pending', 'approved', 'refunding', 'refunded'] } } },
    { $group: { _id: null, quantity: { $sum: '$quantity' } } },
  ]);
  if ((requested[0]?.quantity || 0) + req.body.quantity > line.quantity) {
    return res.status(409).json({ message: 'The requested quantity exceeds the remaining returnable quantity' });
  }
  const data = await ReturnRequest.create({
    customer: req.user.id,
    order: order.id,
    product: line.product,
    variantId: line.variantId || null,
    variantLabel: line.variantLabel || '',
    productName: line.name,
    quantity: req.body.quantity,
    reason: req.body.reason,
  });
  const totalRequested = await ReturnRequest.aggregate([
    { $match: { order: order._id, product: line.product, variantId: line.variantId || null, status: { $in: ['pending', 'approved', 'refunding', 'refunded'] } } },
    { $group: { _id: null, quantity: { $sum: '$quantity' } } },
  ]);
  if ((totalRequested[0]?.quantity || 0) > line.quantity) {
    await ReturnRequest.deleteOne({ _id: data.id });
    return res.status(409).json({ message: 'The requested quantity exceeds the remaining returnable quantity' });
  }
  res.status(201).json({ data });
});

exports.adminListReturns = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const data = await sendPage(res, req.query, filter, ReturnRequest, null, [
    { path: 'customer', select: 'name email phone' },
    { path: 'order', select: 'orderNumber status' },
    { path: 'product', select: 'name sku' },
  ]);
  return data;
});

exports.adminUpdateReturn = asyncHandler(async (req, res) => {
  const record = await ReturnRequest.findById(req.params.id);
  if (!record) return res.status(404).json({ message: 'Return request not found' });
  const existingRefundPayment = record.status === 'refunding'
    ? await Payment.exists({ transactionId: `return-${record.id}` })
    : null;
  const canRecoverRefunding = record.status === 'refunding' && req.body.status === 'refunded' && !existingRefundPayment;
  if (!['pending', 'approved'].includes(record.status) && !canRecoverRefunding) {
    return res.status(409).json({ message: 'This return request is already resolved' });
  }
  let refundAmount = record.refundAmount || 0;
  if (req.body.status === 'refunded') {
    if (record.status !== 'approved' && !canRecoverRefunding) {
      return res.status(409).json({ message: 'Approve the return before recording a refund' });
    }
    const claimed = await ReturnRequest.findOneAndUpdate(
      { _id: record.id, status: canRecoverRefunding ? 'refunding' : 'approved' },
      { $set: { status: 'refunding', updatedBy: req.user.id } },
      { new: true },
    );
    if (!claimed) return res.status(409).json({ message: 'Return status changed concurrently; reload and retry' });
    const order = await Order.findById(record.order);
    const line = order?.items.find((item) => String(item.product) === String(record.product)
      && String(item.variantId || '') === String(record.variantId || ''));
    const discountRatio = order?.subtotal > 0 && order?.discount > 0
      ? Math.max(0, 1 - order.discount / order.subtotal)
      : 1;
    refundAmount = Math.round((line?.unitPrice || 0) * discountRatio * record.quantity * 100) / 100;
    if (order && refundAmount > order.paidAmount && order.discount > 0 && order.paidAmount > 0) {
      refundAmount = order.paidAmount;
    }
    if (!order || !line || refundAmount <= 0) {
      await ReturnRequest.updateOne({ _id: record.id, status: 'refunding' }, { $set: { status: 'approved' } });
      return res.status(409).json({ message: 'The order item cannot be refunded' });
    }
    const alreadyReturned = await ReturnRequest.aggregate([
      { $match: { _id: { $ne: record._id }, order: order._id, product: line.product, variantId: line.variantId || null, status: { $in: ['refunding', 'refunded'] } } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]);
    if ((alreadyReturned[0]?.quantity || 0) + record.quantity > line.quantity) {
      await ReturnRequest.updateOne({ _id: record.id, status: 'refunding' }, { $set: { status: 'approved' } });
      return res.status(409).json({ message: 'The requested quantity exceeds the remaining returnable quantity' });
    }
    const refundedOrder = await Order.findOneAndUpdate(
      { _id: order.id, paidAmount: { $gte: refundAmount } },
      [
        { $set: { paidAmount: { $subtract: ['$paidAmount', refundAmount] } } },
        { $set: { paymentStatus: { $cond: [{ $eq: ['$paidAmount', 0] }, 'refunded', { $cond: [{ $gte: ['$paidAmount', '$total'] }, 'paid', 'partial'] }] } } },
      ],
      { new: true },
    );
    if (!refundedOrder) {
      await ReturnRequest.updateOne({ _id: record.id, status: 'refunding' }, { $set: { status: 'approved' } });
      return res.status(409).json({ message: 'The order has insufficient paid balance for this refund' });
    }
    let refundPayment;
    try {
      refundPayment = await Payment.create({
        order: order.id,
        customer: record.customer,
        amount: refundAmount,
        kind: 'refund',
        method: 'other',
        status: 'refunded',
        transactionId: `return-${record.id}`,
      });
      record.status = 'refunded';
      record.refundAmount = refundAmount;
      await record.save();
    } catch (error) {
      if (refundPayment) await Payment.deleteOne({ _id: refundPayment.id });
      const restoredOrder = await Order.findById(order.id);
      if (restoredOrder) {
        updatePaymentStatus(restoredOrder, await Payment.find({ order: order.id }));
        await restoredOrder.save();
      }
      await ReturnRequest.updateOne({ _id: record.id, status: 'refunding' }, { $set: { status: 'approved' } });
      throw error;
    }
  } else {
    record.status = req.body.status;
  }
  record.adminNote = req.body.adminNote || '';
  record.updatedBy = req.user.id;
  await record.save();
  await Notification.create({
    user: record.customer,
    type: 'return',
    message: record.status === 'refunded'
      ? `A refund of NPR ${refundAmount.toFixed(2)} was recorded for your return`
      : `Your return request was ${record.status}`,
    resourceId: record.id,
  });
  res.json({ data: record });
});

exports.listProductRequests = asyncHandler(async (req, res) => {
  const data = await ProductRequest.find({ customer: req.user.id }).sort({ createdAt: -1 }).limit(100);
  res.json({ data });
});

exports.createProductRequest = asyncHandler(async (req, res) => {
  const data = await ProductRequest.create({ ...req.body, customer: req.user.id });
  res.status(201).json({ data });
});

exports.adminListProductRequests = asyncHandler(async (_req, res) => {
  const rows = await ProductRequest.find().populate('customer', 'name email').sort({ createdAt: -1 }).limit(200);
  res.json({ data: rows });
});

exports.adminUpdateProductRequest = asyncHandler(async (req, res) => {
  const record = await ProductRequest.findById(req.params.id);
  if (!record) return res.status(404).json({ message: 'Product request not found' });
  record.status = req.body.status;
  record.adminNote = req.body.adminNote || '';
  await record.save();
  await Notification.create({
    user: record.customer,
    type: 'system',
    message: `Your product request was updated to ${record.status}`,
    resourceId: record.id,
  });
  res.json({ data: record });
});
