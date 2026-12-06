const { User, Product, StockMovement, Order, Payment, Delivery, asyncHandler, sendPage, escapeRegex, validId } = require('./shared');
const { calculateOrderTotals, deductStock } = require('../services/orderService');
const { buildInvoice } = require('../services/invoiceService');
const { markOrderDelivered } = require('../services/orderTransitionService');

exports.listOrders = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'customer') filter.customer = req.user.id;
  else if (req.user.role === 'supplier') {
    const productIds = await Product.find({ supplier: req.user.id }).distinct('_id');
    filter['items.product'] = { $in: productIds };
  } else if (req.query.customer && validId(req.query.customer)) filter.customer = req.query.customer;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    if (req.user.role === 'supplier') {
      filter.orderNumber = search;
    } else {
      const customers = await User.find({ role: 'customer', $or: [{ name: search }, { email: search }] }).distinct('_id');
      filter.$or = [{ orderNumber: search }, { customer: { $in: customers } }];
    }
  }
  if (req.user.role !== 'supplier') {
    return sendPage(res, req.query, filter, Order, null, [{ path: 'customer', select: 'name email phone address' }, { path: 'items.product', select: 'name sku imageUrl' }]);
  }
  const { page, limit, skip } = require('../utils/api').pagination(req.query);
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate('customer', 'name address')
      .populate('items.product', 'name sku imageUrl supplier'),
    Order.countDocuments(filter),
  ]);
  const data = orders.map((order) => supplierOrderView(order, req.user.id));
  return res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

exports.getOrder = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'customer') filter.customer = req.user.id;
  if (req.user.role === 'supplier') {
    const productIds = await Product.find({ supplier: req.user.id }).distinct('_id');
    filter['items.product'] = { $in: productIds };
  }
  const data = await Order.findOne(filter).populate(
    'customer',
    req.user.role === 'supplier' ? 'name address' : 'name email phone address',
  ).populate('items.product', req.user.role === 'supplier' ? 'name sku imageUrl supplier' : 'name sku imageUrl');
  if (!data) return res.status(404).json({ message: 'Order not found' });
  if (req.user.role === 'supplier') {
    const [payment, delivery] = await Promise.all([
      Payment.findOne({ order: data.id }).sort({ createdAt: -1 }),
      Delivery.findOne({ order: data.id }),
    ]);
    const view = supplierOrderView(data, req.user.id);
    const deliveryValue = delivery?.toObject();
    const paymentValue = payment?.toObject();
    return res.json({
      data: {
        ...view,
        payment: paymentValue ? {
          _id: paymentValue._id,
          method: paymentValue.method,
          status: paymentValue.status,
          paidAt: paymentValue.paidAt,
          createdAt: paymentValue.createdAt,
        } : null,
        delivery: deliveryValue ? { ...deliveryValue, phone: undefined, address: undefined, city: view.customer?.city || '' } : null,
      },
    });
  }
  const [payment, delivery] = await Promise.all([
    Payment.findOne({ order: data.id }).sort({ createdAt: -1 }),
    Delivery.findOne({ order: data.id }),
  ]);
  res.json({ data: { ...data.toObject(), payment, delivery } });
});

exports.createOrder = asyncHandler(async (req, res) => {
  const customerId = req.user.role === 'customer' ? req.user.id : req.body.customer;
  if (!validId(customerId)) return res.status(400).json({ message: 'A valid customer is required' });
  const customer = await User.findOne({ _id: customerId, role: 'customer', isActive: true });
  if (!customer) return res.status(404).json({ message: 'Customer not found' });
  if (!Array.isArray(req.body.items) || req.body.items.length === 0) return res.status(400).json({ message: 'At least one order item is required' });
  if (req.body.items.length > 50) return res.status(400).json({ message: 'An order cannot contain more than 50 items' });
  const quantities = new Map();
  for (const item of req.body.items) {
    const productId = item.product || item.productId;
    if (!validId(productId) || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 1000) {
      return res.status(400).json({ message: 'Each item requires a valid product and positive integer quantity' });
    }
    const totalQuantity = (quantities.get(String(productId)) || 0) + Number(item.quantity);
    if (totalQuantity > 1000) return res.status(400).json({ message: 'Quantity per product cannot exceed 1000' });
    quantities.set(String(productId), totalQuantity);
  }
  const products = await Product.find({ _id: { $in: [...quantities.keys()] }, isActive: true });
  if (products.length !== quantities.size) return res.status(400).json({ message: 'One or more products are unavailable' });
  const items = products.map((product) => {
    const quantity = quantities.get(String(product.id));
    if (quantity < product.minOrderQuantity) {
      const error = new Error(`Minimum order quantity for ${product.name} is ${product.minOrderQuantity}`);
      error.status = 400;
      throw error;
    }
    if (product.stock < quantity && product.availabilityStatus !== 'pre-order') {
      const error = new Error(`Insufficient stock for ${product.name}`);
      error.status = 409;
      throw error;
    }
    return {
      product: product.id, name: product.name, sku: product.sku, brand: product.brand, quantity,
      stockDeducted: 0, preOrderQuantity: quantity, unitPrice: product.sellingPrice,
      lineTotal: quantity * product.sellingPrice,
    };
  });
  let totals;
  try {
    totals = calculateOrderTotals(items, {
      discount: req.user.role === 'admin' ? req.body.discount : 0,
      tax: 0,
    });
  } catch (error) {
    return res.status(error.status || 400).json({ message: error.message });
  }
  const updated = [];
  let createdOrder;
  try {
    for (const item of items) {
      const source = products.find((candidate) => String(candidate.id) === String(item.product));
      const stockToDeduct = Math.min(source.stock, item.quantity);
      if (stockToDeduct > 0) {
        const product = await deductStock(item.product, stockToDeduct);
        if (!product) throw Object.assign(new Error(`Stock changed while ordering ${item.name}; retry the order`), { status: 409 });
        item.stockDeducted = stockToDeduct;
        item.preOrderQuantity = item.quantity - stockToDeduct;
        updated.push({ product, item, quantity: stockToDeduct });
      }
    }
    const paymentMethod = req.body.paymentMethod === 'online' ? 'online' : 'cod';
    const addressValue = req.body.shippingAddress || req.body.deliveryAddress || customer.address;
    const shippingAddress = typeof addressValue === 'string'
      ? addressValue
      : [addressValue?.street, addressValue?.city || 'Pokhara', addressValue?.country || 'Nepal'].filter(Boolean).join(', ');
    const order = await Order.create({
      customer: customer.id, items, ...totals,
      paymentMethod, shippingAddress, notes: req.body.notes,
    });
    createdOrder = order;
    if (updated.length) await StockMovement.insertMany(updated.map(({ product, item, quantity }) => ({
      product: product.id, type: 'sale', quantity, previousStock: product.stock + quantity,
      newStock: product.stock, reason: 'sale', note: 'Customer order', reference: order.orderNumber, createdBy: req.user.id,
    })));
    if (order.total > 0) {
      await Payment.create({ order: order.id, customer: customer.id, amount: order.total, method: paymentMethod, status: 'pending' });
    }
    await Delivery.create({
      order: order.id, recipientName: customer.name, phone: customer.phone,
      address: shippingAddress || 'Pokhara, Nepal', city: 'Pokhara', status: 'pending',
    });
    res.status(201).json({ data: order });
  } catch (error) {
    if (createdOrder) {
      await Promise.all([Order.deleteOne({ _id: createdOrder.id }), Payment.deleteMany({ order: createdOrder.id }), Delivery.deleteMany({ order: createdOrder.id })]);
      await StockMovement.deleteMany({ reference: createdOrder.orderNumber });
    }
    await Promise.all(updated.map(({ product, quantity }) => Product.updateOne({ _id: product.id }, { $inc: { stock: quantity } })));
    throw error;
  }
});

exports.updateOrderStatus = asyncHandler(async (req, res) => {
  const allowed = ['processing', 'shipped', 'delivered', 'cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ message: 'Status must be processing, shipped, delivered or cancelled' });
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (order.status === 'cancelled' || order.status === 'delivered') {
    return res.status(409).json({ message: `A ${order.status} order cannot be changed` });
  }
  const nextStatus = req.body.status;
  const allowedNext = order.status === 'pending' ? ['processing', 'cancelled']
    : order.status === 'processing' ? ['shipped', 'cancelled']
      : order.status === 'shipped' ? ['delivered', 'cancelled'] : [];
  if (!allowedNext.includes(nextStatus)) {
    return res.status(409).json({ message: `Cannot move order from ${order.status} to ${nextStatus}` });
  }
  const fulfilledPreorders = [];
  if (nextStatus === 'shipped') {
    for (const item of order.items.filter((line) => line.preOrderQuantity > 0)) {
      const product = await deductStock(item.product, item.preOrderQuantity);
      if (!product) {
        await Promise.all(fulfilledPreorders.map(({ product: fulfilled, quantity }) => Product.updateOne({ _id: fulfilled.id }, { $inc: { stock: quantity } })));
        return res.status(409).json({ message: `Insufficient stock to fulfill pre-order item ${item.name}` });
      }
      fulfilledPreorders.push({ product, item, quantity: item.preOrderQuantity });
    }
  }
  if (nextStatus === 'delivered') {
    try {
      const delivered = await markOrderDelivered(order.id);
      return res.json({ data: delivered });
    } catch (error) {
      return res.status(error.status || 409).json({ message: error.message });
    }
  }
  const claimed = await Order.findOneAndUpdate({ _id: order.id, status: order.status }, { $set: { status: nextStatus } }, { new: true });
  if (!claimed) {
    await Promise.all(fulfilledPreorders.map(({ product, quantity }) => Product.updateOne({ _id: product.id }, { $inc: { stock: quantity } })));
    return res.status(409).json({ message: 'Order status changed concurrently; reload and retry' });
  }
  if (fulfilledPreorders.length) {
    try {
      for (const { item, quantity } of fulfilledPreorders) {
        item.stockDeducted += quantity;
        item.preOrderQuantity = 0;
      }
      claimed.items = order.items;
      await claimed.save();
      await StockMovement.insertMany(fulfilledPreorders.map(({ product, quantity, item }) => ({
        product: product.id, type: 'sale', quantity, previousStock: product.stock + quantity, newStock: product.stock,
        reason: 'pre-order fulfillment', note: 'Pre-order fulfilled before shipment',
        reference: order.orderNumber, createdBy: req.user.id,
      })));
    } catch (error) {
      await Promise.all(fulfilledPreorders.map(({ product, quantity }) => Product.updateOne({ _id: product.id }, { $inc: { stock: quantity } })));
      await StockMovement.deleteMany({ reference: order.orderNumber, reason: 'pre-order fulfillment' });
      await Order.findOneAndUpdate({ _id: order.id, status: 'shipped' }, { $set: { status: order.status, items: order.items } });
      throw error;
    }
  }
  if (nextStatus === 'cancelled') {
    const payments = await Payment.find({ order: order.id, status: { $in: ['completed', 'paid'] } });
    if (order.paidAmount > 0 || payments.some((payment) => ['completed', 'paid'].includes(payment.status))) {
      await Order.findByIdAndUpdate(order.id, { status: order.status });
      return res.status(409).json({ message: 'Refund or void completed payments before cancelling this order' });
    }
    for (const item of order.items) {
      const restored = item.stockDeducted ?? item.quantity;
      if (!restored) continue;
      const product = await Product.findByIdAndUpdate(item.product, { $inc: { stock: restored } }, { new: true });
      if (product) await StockMovement.create({
        product: product.id, type: 'return', quantity: restored, previousStock: product.stock - restored,
        newStock: product.stock, reason: 'cancelled order', note: 'Order cancelled', reference: order.orderNumber, createdBy: req.user.id,
      });
    }
  }
  res.json({ data: claimed });
});

exports.invoice = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'customer') filter.customer = req.user.id;
  if (req.user.role === 'supplier') return res.status(403).json({ message: 'Suppliers cannot access customer invoices' });
  const order = await Order.findOne(filter).populate('customer', 'name email phone address').populate('items.product', 'name sku brand');
  if (!order) return res.status(404).json({ message: 'Order not found' });
  const payment = await Payment.findOne({ order: order.id }).sort({ createdAt: -1 });
  res.type('html').send(buildInvoice(order, payment));
});

function supplierOrderView(order, supplierId) {
  const value = order.toObject ? order.toObject() : { ...order };
  const safeValue = { ...value };
  delete safeValue.notes;
  const items = value.items.filter((item) => String(item.product?.supplier || '') === String(supplierId));
  const ownSubtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const addressParts = String(value.customer?.address || '').split(',').map((part) => part.trim()).filter(Boolean);
  const city = addressParts.at(-1)?.toLowerCase() === 'nepal' ? addressParts.at(-2) || '' : addressParts.at(-1) || '';
  return {
    ...safeValue,
    customer: value.customer ? { _id: value.customer._id, name: value.customer.name, city } : null,
    shippingAddress: city,
    items,
    subtotal: ownSubtotal,
    ownSubtotal,
    discount: 0,
    tax: 0,
    total: ownSubtotal,
  };
}
