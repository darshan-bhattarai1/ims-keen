const people = require('./peopleController');
const { User, Order, asyncHandler, pagination } = require('./shared');
const MessageThread = require('../models/MessageThread');
const ReturnRequest = require('../models/ReturnRequest');
const ProductRequest = require('../models/ProductRequest');

const PROFILE_FIELDS = 'name email phone phoneVerified phoneVerifiedAt emailVerified emailVerifiedAt isActive address addresses currencyPreference createdAt updatedAt';
const MESSAGE_PRODUCT_FIELDS = 'name sku imageUrl images sellingPrice isActive status';

module.exports = {
  list: people.listPeople('customer'),
  profile: asyncHandler(async (req, res) => {
    const customer = await User.findOne({ _id: req.params.id, role: 'customer' }).select(PROFILE_FIELDS);
    if (!customer) return res.status(404).json({ message: 'Customer not found' });

    const { page, limit, skip } = pagination(req.query);
    const filter = { customer: customer._id };
    const [orders, orderCount, returns, returnCount, productRequests, productRequestCount, thread] = await Promise.all([
      Order.find(filter).select('orderNumber createdAt status paymentStatus total subtotal discount paymentMethod shippingAddress items timeline')
        .populate('items.product', 'name sku imageUrl images').sort({ createdAt: -1 }).skip(skip).limit(limit),
      Order.countDocuments(filter),
      ReturnRequest.find(filter).select('order productName variantLabel quantity reason status createdAt')
        .populate('order', 'orderNumber').sort({ createdAt: -1 }).skip(skip).limit(limit),
      ReturnRequest.countDocuments(filter),
      ProductRequest.find(filter).select('name description quantity targetPrice status createdAt')
        .sort({ createdAt: -1 }).skip(skip).limit(limit),
      ProductRequest.countDocuments(filter),
      MessageThread.findOne(filter).select('messages updatedAt'),
    ]);

    if (thread) await thread.populate('messages.product', MESSAGE_PRODUCT_FIELDS);
    const pageInfo = (total) => ({ page, limit, total, pages: Math.ceil(total / limit) });
    res.json({
      data: {
        customer,
        orders,
        returns,
        productRequests,
        messages: thread?.messages || [],
        threadId: thread?._id || null,
      },
      pagination: {
        orders: pageInfo(orderCount),
        returns: pageInfo(returnCount),
        productRequests: pageInfo(productRequestCount),
      },
    });
  }),
  create: people.createPerson('customer'),
  update: people.updatePerson('customer'),
  deactivate: people.deletePerson('customer'),
};
