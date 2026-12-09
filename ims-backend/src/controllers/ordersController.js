const { User, Product, StockMovement, Order, Payment, Delivery, Settings, asyncHandler, sendPage, escapeRegex, validId } = require('./shared');
const { calculateOrderTotals, deductStock, restoreStock, resolveVariant } = require('../services/orderService');
const { buildInvoice } = require('../services/invoiceService');
const { markOrderDelivered } = require('../services/orderTransitionService');
const { campaignDiscounts, orderUnitPrice } = require('../services/pricingService');
const Notification = require('../models/Notification');

exports.listOrders = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'customer') filter.customer = req.user.id;
  else if (req.query.customer && validId(req.query.customer)) filter.customer = req.query.customer;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    const customers = await User.find({ role: 'customer', $or: [{ name: search }, { email: search }] }).distinct('_id');
    filter.$or = [{ orderNumber: search }, { customer: { $in: customers } }];
  }
  return sendPage(res, req.query, filter, Order, null, [{ path: 'customer', select: 'name email phone address' }, { path: 'items.product', select: 'name sku imageUrl' }]);
});

exports.getOrder = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'customer') filter.customer = req.user.id;
  const data = await Order.findOne(filter).populate(
    'customer',
    'name email phone address',
  ).populate('items.product', 'name sku imageUrl');
  if (!data) return res.status(404).json({ message: 'Order not found' });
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
  const productIds = new Set();
  for (const item of req.body.items) {
    const productId = item.product || item.productId;
    if (!validId(productId) || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 50) {
      return res.status(400).json({ message: 'Each item requires a valid product and a quantity between 1 and 50' });
    }
    productIds.add(String(productId));
  }
  const products = await Product.find({
    _id: { $in: [...productIds] },
    isActive: true,
    $or: [{ status: 'active' }, { status: { $exists: false } }],
  });
  if (products.length !== productIds.size) return res.status(400).json({ message: 'One or more products are unavailable' });
  const productById = new Map(products.map((candidate) => [String(candidate.id), candidate]));
  const quantities = new Map();
  for (const item of req.body.items) {
    const productId = String(item.product || item.productId);
    const product = productById.get(productId);
    const variant = resolveVariant(product, item.variantId || null);
    if (!variant || !variant.isActive) {
      return res.status(400).json({ message: 'The selected variant is not available for this product' });
    }
    const effectiveVariantId = variant.legacy ? null : String(variant.id);
    const key = `${productId}:${effectiveVariantId || 'default'}`;
    const totalQuantity = (quantities.get(key)?.quantity || 0) + Number(item.quantity);
    if (totalQuantity > 50) return res.status(400).json({ message: 'Quantity per product and variant cannot exceed 50' });
    quantities.set(key, { productId, variantId: effectiveVariantId, quantity: totalQuantity });
  }
  const discounts = await campaignDiscounts(products);
  const items = [...quantities.values()].map(({ productId, variantId, quantity }) => {
    const product = productById.get(productId);
    const variant = resolveVariant(product, variantId);
    if (variant.stock < quantity && product.availabilityStatus !== 'pre-order') {
      const error = new Error(`Insufficient stock for ${product.name}`);
      error.status = 409;
      throw error;
    }
    const discount = discounts.get(String(product.id)) || 0;
    const unitPrice = orderUnitPrice(product, discount, variant.legacy ? null : variant);
    return {
      product: product.id,
      ...(variant.legacy ? {} : { variantId: variant.id }),
      variantLabel: variant.legacy ? '' : variant.label,
      name: product.name, sku: variant.sku, brand: product.brand, quantity,
      stockDeducted: 0, preOrderQuantity: quantity, unitPrice,
      lineTotal: quantity * unitPrice,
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
      const source = productById.get(String(item.product));
      const sourceVariant = resolveVariant(source, item.variantId);
      let stockToDeduct = Math.min(sourceVariant.stock, item.quantity);
      if (stockToDeduct > 0) {
        let product = await deductStock(item.product, stockToDeduct, item.variantId);
        if (!product && source.availabilityStatus === 'pre-order') {
          const latest = await Product.findById(item.product);
          const latestVariant = latest ? resolveVariant(latest, item.variantId) : null;
          stockToDeduct = Math.min(latestVariant?.stock || 0, item.quantity);
          if (stockToDeduct > 0) product = await deductStock(item.product, stockToDeduct, item.variantId);
          else {
            item.stockDeducted = 0;
            item.preOrderQuantity = item.quantity;
            continue;
          }
        }
        if (!product) throw Object.assign(new Error(`Stock changed while ordering ${item.name}; retry the order`), { status: 409 });
        item.stockDeducted = stockToDeduct;
        item.preOrderQuantity = item.quantity - stockToDeduct;
        updated.push({ product, item, quantity: stockToDeduct, variantId: item.variantId });
      }
    }
    const paymentMethod = req.body.paymentMethod === 'online' ? 'online' : 'cod';
    const addressValue = req.body.shippingAddress || req.body.deliveryAddress || customer.address;
    const ward = addressValue?.ward
      ? (/^ward\b/i.test(String(addressValue.ward)) ? String(addressValue.ward) : `Ward ${addressValue.ward}`)
      : '';
    const shippingAddress = typeof addressValue === 'string'
      ? addressValue
      : [addressValue?.province, addressValue?.district, addressValue?.city || 'Pokhara', ward, addressValue?.landmark || addressValue?.street, addressValue?.country || 'Nepal'].filter(Boolean).join(', ');
    const deliveryCity = typeof addressValue === 'object' && addressValue?.city ? addressValue.city : 'Pokhara';
    const order = await Order.create({
      customer: customer.id, items, ...totals,
      paymentMethod, shippingAddress, notes: req.body.notes,
    });
    createdOrder = order;
    if (updated.length) await StockMovement.insertMany(updated.map(({ product, item, quantity }) => ({
      product: product.id, variantId: item.variantId || null, variantSku: item.sku, variantLabel: item.variantLabel,
      type: 'sale', quantity,
      previousStock: item.variantId ? product.variants.id(item.variantId).stock + quantity : product.stock + quantity,
      newStock: item.variantId ? product.variants.id(item.variantId).stock : product.stock,
      reason: 'sale', note: 'Customer order', reference: order.orderNumber, createdBy: req.user.id,
    })));
    if (order.total > 0) {
      await Payment.create({ order: order.id, customer: customer.id, amount: order.total, method: paymentMethod, status: 'pending' });
    }
    await Delivery.create({
      order: order.id, recipientName: customer.name, phone: customer.phone,
      address: shippingAddress || 'Pokhara, Nepal', city: deliveryCity, status: 'pending',
    });
    const settings = await Settings.findOne({ key: 'store' }).select('notifications.newOrders');
    if (settings?.notifications?.newOrders) {
      const administrators = await User.find({ role: 'admin', isActive: true }).select('_id');
      if (administrators.length) await Notification.insertMany(administrators.map((administrator) => ({
        user: administrator.id,
        type: 'order',
        message: `New order ${order.orderNumber} requires review`,
        resourceId: order.id,
      })));
    }
    res.status(201).json({ data: order });
  } catch (error) {
    if (createdOrder) {
      await Promise.all([Order.deleteOne({ _id: createdOrder.id }), Payment.deleteMany({ order: createdOrder.id }), Delivery.deleteMany({ order: createdOrder.id }), Notification.deleteMany({ resourceId: createdOrder.id })]);
      await StockMovement.deleteMany({ reference: createdOrder.orderNumber });
    }
    await Promise.all(updated.map(({ product, quantity, variantId }) => restoreStock(product.id, quantity, variantId)));
    throw error;
  }
});

exports.updateOrderStatus = asyncHandler(async (req, res) => {
  const allowed = ['processing', 'shipped', 'delivered', 'cancelled'];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ message: 'Status must be processing, shipped, delivered or cancelled' });
  const orderFilter = { _id: req.params.id };
  if (req.customerCancellation) orderFilter.customer = req.user.id;
  const order = await Order.findOne(orderFilter);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (order.status === 'cancelled' || order.status === 'delivered') {
    return res.status(409).json({ message: `A ${order.status} order cannot be changed` });
  }
  if (req.customerCancellation && !['pending', 'confirmed', 'processing'].includes(order.status)) {
    return res.status(409).json({ message: 'Shipped orders cannot be cancelled by the customer' });
  }
  const nextStatus = req.body.status;
  const allowedNext = order.status === 'pending' ? ['processing', 'cancelled']
    : order.status === 'confirmed' ? ['processing', 'shipped', 'cancelled']
      : order.status === 'processing' ? ['shipped', 'cancelled']
        : order.status === 'shipped' ? ['delivered', 'cancelled'] : [];
  if (!allowedNext.includes(nextStatus)) {
    return res.status(409).json({ message: `Cannot move order from ${order.status} to ${nextStatus}` });
  }
  if (nextStatus === 'cancelled') {
    const payments = await Payment.find({ order: order.id, status: { $in: ['completed', 'paid'] } });
    if (order.paidAmount > 0 || payments.length) {
      return res.status(409).json({ message: 'Refund or void completed payments before cancelling this order' });
    }
  }
  const fulfilledPreorders = [];
  if (nextStatus === 'shipped') {
    for (const item of order.items.filter((line) => line.preOrderQuantity > 0)) {
      const product = await deductStock(item.product, item.preOrderQuantity, item.variantId);
      if (!product) {
        await Promise.all(fulfilledPreorders.map(({ product: fulfilled, quantity, variantId }) => restoreStock(fulfilled.id, quantity, variantId)));
        return res.status(409).json({ message: `Insufficient stock to fulfill pre-order item ${item.name}` });
      }
      fulfilledPreorders.push({ product, item, quantity: item.preOrderQuantity, variantId: item.variantId });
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
  const claimed = await Order.findOneAndUpdate(
    { _id: order.id, status: order.status },
    { $set: { status: nextStatus }, $push: { timeline: { status: nextStatus } } },
    { new: true },
  );
  if (!claimed) {
    await Promise.all(fulfilledPreorders.map(({ product, quantity, variantId }) => restoreStock(product.id, quantity, variantId)));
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
      await StockMovement.insertMany(fulfilledPreorders.map(({ product, quantity, item, variantId }) => ({
        product: product.id, variantId: variantId || null, variantSku: item.sku, variantLabel: item.variantLabel,
        type: 'sale', quantity,
        previousStock: variantId ? product.variants.id(variantId).stock + quantity : product.stock + quantity,
        newStock: variantId ? product.variants.id(variantId).stock : product.stock,
        reason: 'pre-order fulfillment', note: 'Pre-order fulfilled before shipment',
        reference: order.orderNumber, createdBy: req.user.id,
      })));
    } catch (error) {
      await Promise.all(fulfilledPreorders.map(({ product, quantity, variantId }) => restoreStock(product.id, quantity, variantId)));
      await StockMovement.deleteMany({ reference: order.orderNumber, reason: 'pre-order fulfillment' });
      await Order.findOneAndUpdate({ _id: order.id, status: 'shipped' }, { $set: { status: order.status, items: order.items } });
      throw error;
    }
  }
  if (nextStatus === 'cancelled') {
    for (const item of order.items) {
      const restored = item.stockDeducted ?? item.quantity;
      if (!restored) continue;
      const product = await restoreStock(item.product, restored, item.variantId);
      if (product) {
        const stock = item.variantId ? product.variants.id(item.variantId).stock : product.stock;
        await StockMovement.create({
        product: product.id, variantId: item.variantId || null, variantSku: item.sku, variantLabel: item.variantLabel,
        type: 'return', quantity: restored, previousStock: stock - restored,
        newStock: stock, reason: 'cancelled order', note: 'Order cancelled', reference: order.orderNumber, createdBy: req.user.id,
      });
      }
    }
    await Delivery.updateMany({ order: order.id, status: { $ne: 'delivered' } }, { $set: { status: 'failed', notes: 'Order cancelled' } });
  }
  await Notification.create({
    user: order.customer,
    type: 'order',
    message: `Order ${order.orderNumber} status: ${nextStatus}`,
    resourceId: order.id,
  });
  res.json({ data: claimed });
});

exports.cancelOwnOrder = asyncHandler(async (req, res, next) => {
  req.customerCancellation = true;
  req.body = { status: 'cancelled' };
  return exports.updateOrderStatus(req, res, next);
});

exports.reorder = asyncHandler(async (req, res, next) => {
  const order = await Order.findOne({ _id: req.params.id, customer: req.user.id });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  req.body = {
    items: order.items.map((item) => ({ product: item.product, variantId: item.variantId || undefined, quantity: item.quantity })),
    paymentMethod: order.paymentMethod,
    shippingAddress: order.shippingAddress,
  };
  return exports.createOrder(req, res, next);
});

exports.invoice = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'customer') filter.customer = req.user.id;
  const order = await Order.findOne(filter).populate('customer', 'name email phone address').populate('items.product', 'name sku brand');
  if (!order) return res.status(404).json({ message: 'Order not found' });
  const payment = await Payment.findOne({ order: order.id }).sort({ createdAt: -1 });
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src-attr 'unsafe-inline'");
  res.type('html').send(buildInvoice(order, payment));
});
