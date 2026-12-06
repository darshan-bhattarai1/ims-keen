const { Order, Feedback, asyncHandler, sendPage, validId, adminRoles } = require('./shared');

exports.listFeedback = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'customer' ? { user: req.user.id } : {};
  if (req.query.product && validId(req.query.product)) filter.product = req.query.product;
  if (req.query.status) filter.status = req.query.status;
  return sendPage(res, req.query, filter, Feedback, null, [
    { path: 'user', select: 'name' },
    { path: 'product', select: 'name sku' },
    { path: 'order', select: 'orderNumber items', populate: { path: 'items.product', select: 'name sku' } },
  ]);
});

exports.createFeedback = asyncHandler(async (req, res) => {
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Rating must be an integer from 1 to 5' });
  const orderId = req.body.order || req.body.orderId;
  if (!validId(orderId)) return res.status(400).json({ message: 'Feedback must reference a delivered order' });
  const orderFilter = { _id: orderId, status: 'delivered' };
  if (req.user.role === 'customer') orderFilter.customer = req.user.id;
  const order = await Order.findOne(orderFilter);
  if (!order) return res.status(400).json({ message: 'Feedback is available only for your delivered orders' });
  const existing = await Feedback.exists({ order: order.id, user: req.user.id });
  if (existing) return res.status(409).json({ message: 'Feedback has already been submitted for this order' });
  const priceRating = Number(req.body.priceRating ?? rating);
  const deliveryTimeRating = Number(req.body.deliveryTimeRating ?? rating);
  if (![priceRating, deliveryTimeRating].every((value) => Number.isInteger(value) && value >= 1 && value <= 5)) {
    return res.status(400).json({ message: 'Price and delivery-time ratings must be integers from 1 to 5' });
  }
  const data = await Feedback.create({
    user: req.user.id, order: order.id, rating, priceRating, deliveryTimeRating, comment: req.body.comment,
  });
  res.status(201).json({ data });
});

exports.updateFeedback = asyncHandler(async (req, res) => {
  const data = await Feedback.findById(req.params.id);
  if (!data) return res.status(404).json({ message: 'Feedback not found' });
  if (req.user.role === 'customer' && String(data.user) !== String(req.user.id)) {
    return res.status(404).json({ message: 'Feedback not found' });
  }
  if (req.user.role === 'customer' && data.status !== 'pending') {
    return res.status(409).json({ message: 'Feedback can only be edited while pending' });
  }
  if (req.body.status !== undefined) {
    if (!adminRoles.includes(req.user.role)) return res.status(403).json({ message: 'Only administrators can moderate feedback' });
    if (!['published', 'rejected', 'visible', 'hidden'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be published or rejected' });
    data.status = req.body.status;
  }
  if (String(data.user) === String(req.user.id) && req.user.role === 'customer') {
    if (req.body.rating !== undefined) data.rating = req.body.rating;
    if (req.body.comment !== undefined) data.comment = req.body.comment;
    data.status = 'pending';
  }
  await data.save();
  res.json({ data });
});

exports.productRatings = asyncHandler(async (_req, res) => {
  const data = await Feedback.aggregate([
    { $match: { order: { $ne: null }, status: { $nin: ['rejected', 'hidden'] } } },
    { $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'order' } },
    { $unwind: '$order' },
    { $unwind: '$order.items' },
    { $group: {
      _id: '$order.items.product',
      averagePriceRating: { $avg: '$priceRating' },
      averageDeliveryTimeRating: { $avg: '$deliveryTimeRating' },
      feedbackCount: { $sum: 1 },
    } },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $project: {
      _id: 0,
      productId: '$_id',
      productName: '$product.name',
      sku: '$product.sku',
      averagePriceRating: { $round: ['$averagePriceRating', 2] },
      averageDeliveryTimeRating: { $round: ['$averageDeliveryTimeRating', 2] },
      feedbackCount: 1,
    } },
    { $sort: { productName: 1 } },
  ]);
  res.json({ data });
});
