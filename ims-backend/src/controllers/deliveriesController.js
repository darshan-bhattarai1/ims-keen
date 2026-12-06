const { User, Product, Order, Delivery, asyncHandler, sendPage, validId } = require('./shared');
const { markOrderDelivered } = require('../services/orderTransitionService');

exports.listDeliveries = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.order && validId(req.query.order)) filter.order = req.query.order;
  if (req.user.role === 'customer') {
    const orders = await Order.find({ customer: req.user.id }).distinct('_id');
    filter.order = { $in: orders };
  } else if (req.user.role === 'supplier') {
    const productIds = await Product.find({ supplier: req.user.id }).distinct('_id');
    const orders = await Order.find({ 'items.product': { $in: productIds } }).distinct('_id');
    filter.order = { $in: orders };
  }
  return sendPage(res, req.query, filter, Delivery, null, [{ path: 'order', select: 'orderNumber customer total status', populate: { path: 'customer', select: 'name email' } }]);
});

exports.createDelivery = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.body.order).populate('customer');
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (req.user.role === 'customer' && String(order.customer.id) !== String(req.user.id)) {
    return res.status(403).json({ message: 'You cannot create delivery for this order' });
  }
  const data = await Delivery.create({
    order: order.id,
    recipientName: req.body.recipientName || order.customer.name,
    phone: req.body.phone || order.customer.phone,
    address: req.body.address || order.customer.address,
    city: req.body.city, trackingNumber: req.body.trackingNumber,
    estimatedDelivery: req.body.estimatedDelivery, notes: req.body.notes,
  });
  res.status(201).json({ data });
});

exports.updateDelivery = asyncHandler(async (req, res) => {
  const delivery = await Delivery.findById(req.params.id);
  if (!delivery) return res.status(404).json({ message: 'Delivery not found' });
  if (req.body.status === 'delivered') {
    const order = await Order.findById(delivery.order).select('status');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (delivery.status !== 'delivered' || order.status !== 'delivered') await markOrderDelivered(delivery.order);
  }
  for (const key of ['recipientName', 'phone', 'address', 'city', 'trackingNumber', 'status', 'estimatedDelivery', 'notes']) {
    if (req.body[key] !== undefined) delivery[key] = req.body[key];
  }
  if (!['pending', 'packed', 'in_transit', 'delivered', 'failed', 'returned'].includes(delivery.status)) {
    return res.status(400).json({ message: 'Invalid delivery status' });
  }
  if (delivery.status === 'delivered') delivery.deliveredAt = delivery.deliveredAt || new Date();
  await delivery.save();
  res.json({ data: delivery });
});
