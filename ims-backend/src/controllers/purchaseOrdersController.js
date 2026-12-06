const PurchaseOrder = require('../models/PurchaseOrder');
const Product = require('../models/Product');
const User = require('../models/User');
const StockMovement = require('../models/StockMovement');
const asyncHandler = require('../utils/asyncHandler');
const { sendPage, validId } = require('./shared');

exports.listPurchaseOrders = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'supplier') filter.supplier = req.user.id;
  else if (req.query.supplier && validId(req.query.supplier)) filter.supplier = req.query.supplier;
  if (req.query.status) filter.status = req.query.status;
  const productFields = req.user.role === 'supplier' ? 'name sku brand stock' : 'name sku brand stock costPrice';
  const createdByFields = req.user.role === 'supplier' ? 'name' : 'name email';
  return sendPage(res, req.query, filter, PurchaseOrder, null, [
    { path: 'supplier', select: 'name companyName email phone' },
    { path: 'product', select: productFields },
    { path: 'createdBy', select: createdByFields },
  ]);
});

exports.createPurchaseOrder = asyncHandler(async (req, res) => {
  const supplierId = req.body.supplier;
  const productId = req.body.product;
  const quantity = Number(req.body.quantity);
  if (!validId(supplierId) || !validId(productId) || !Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({ message: 'A valid supplier, product and positive integer quantity are required' });
  }
  const [supplier, product] = await Promise.all([
    User.findOne({ _id: supplierId, role: 'supplier', isActive: true }),
    Product.findOne({ _id: productId, isActive: true }),
  ]);
  if (!supplier) return res.status(404).json({ message: 'Supplier not found' });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  if (String(product.supplier) !== String(supplier.id)) {
    return res.status(400).json({ message: 'The selected product is not assigned to this supplier' });
  }
  const unitCost = req.body.unitCost === undefined ? product.costPrice : Number(req.body.unitCost);
  if (!Number.isFinite(unitCost) || unitCost < 0) return res.status(400).json({ message: 'Unit cost must be a non-negative number' });
  const data = await PurchaseOrder.create({
    supplier: supplier.id,
    product: product.id,
    quantity,
    unitCost,
    totalCost: quantity * unitCost,
    notes: req.body.notes || '',
    createdBy: req.user.id,
  });
  await data.populate([
    { path: 'supplier', select: 'name companyName email phone' },
    { path: 'product', select: 'name sku brand stock costPrice' },
  ]);
  res.status(201).json({ data });
});

exports.updatePurchaseOrderStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!['accepted', 'delivered', 'cancelled'].includes(status)) {
    return res.status(400).json({ message: 'Status must be accepted, delivered or cancelled' });
  }
  const filter = { _id: req.params.id };
  if (req.user.role === 'supplier') filter.supplier = req.user.id;
  const order = await PurchaseOrder.findOne(filter);
  if (!order) return res.status(404).json({ message: 'Purchase order not found' });
  if (req.user.role === 'supplier' && status !== 'accepted') {
    return res.status(403).json({ message: 'Suppliers may only accept purchase requests' });
  }
  const validTransition = (order.status === 'requested' && status === 'accepted')
    || (req.user.role === 'admin' && ['requested', 'accepted'].includes(order.status) && status === 'cancelled')
    || (req.user.role === 'admin' && ['requested', 'accepted'].includes(order.status) && status === 'delivered');
  if (!validTransition) return res.status(409).json({ message: `Cannot move purchase order from ${order.status} to ${status}` });

  const now = new Date();
  const claimed = await PurchaseOrder.findOneAndUpdate(
    { _id: order.id, status: order.status },
    { $set: { status, ...(status === 'accepted' ? { acceptedAt: now } : {}), ...(status === 'delivered' ? { deliveredAt: now } : {}) } },
    { new: true },
  );
  if (!claimed) return res.status(409).json({ message: 'Purchase order changed concurrently; reload and retry' });

  if (status === 'delivered') {
    const product = await Product.findByIdAndUpdate(order.product, { $inc: { stock: order.quantity } }, { new: true });
    if (!product) {
      await PurchaseOrder.findOneAndUpdate({ _id: order.id, status: 'delivered' }, { $set: { status: order.status, deliveredAt: null } });
      return res.status(404).json({ message: 'Purchase product not found' });
    }
    try {
      await StockMovement.create({
        product: product.id,
        type: 'purchase',
        quantity: order.quantity,
        unitCost: order.unitCost,
        previousStock: product.stock - order.quantity,
        newStock: product.stock,
        reason: 'supplier purchase order',
        note: `Received ${order.orderNumber}`,
        reference: order.orderNumber,
        createdBy: req.user.id,
      });
    } catch (error) {
      await Product.updateOne({ _id: product.id, stock: product.stock }, { $inc: { stock: -order.quantity } });
      await PurchaseOrder.findOneAndUpdate({ _id: order.id, status: 'delivered' }, { $set: { status: order.status, deliveredAt: null } });
      throw error;
    }
  }
  const productFields = req.user.role === 'supplier' ? 'name sku brand stock' : 'name sku brand stock costPrice';
  await claimed.populate([
    { path: 'supplier', select: 'name companyName email phone' },
    { path: 'product', select: productFields },
    ...(req.user.role === 'supplier' ? [{ path: 'createdBy', select: 'name' }] : []),
  ]);
  res.json({ data: claimed });
});
