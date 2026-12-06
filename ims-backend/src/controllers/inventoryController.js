const { Product, StockMovement, asyncHandler, sendPage, pagination, validId } = require('./shared');

exports.listMovements = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.product && validId(req.query.product)) filter.product = req.query.product;
  if (req.query.productId && validId(req.query.productId)) filter.product = req.query.productId;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.reason) filter.reason = req.query.reason;
  return sendPage(res, req.query, filter, StockMovement, null, [
    { path: 'product', select: 'name sku' }, { path: 'createdBy', select: 'name email' },
  ]);
});

exports.adjustStock = asyncHandler(async (req, res) => {
  const { productId: requestedProductId, product, type, quantity, delta, reason, notes, note, reference } = req.body;
  const productId = requestedProductId || product;
  if (!validId(productId)) return res.status(400).json({ message: 'A valid product is required' });
  if (!['add', 'remove', 'set', 'purchase', 'sale', 'adjustment', 'return'].includes(type)) return res.status(400).json({ message: 'Type must be add, remove or set' });
  let change;
  let newStock;
  let movementType;
  if (['set', 'adjustment'].includes(type)) {
    if (type === 'set') {
      newStock = Number(quantity);
      if (!Number.isInteger(newStock) || newStock < 0) return res.status(400).json({ message: 'Set quantity must be a non-negative integer' });
    } else {
    change = Number(delta);
    if (!Number.isInteger(change) || change === 0) return res.status(400).json({ message: 'Adjustment delta must be a non-zero integer' });
    }
  } else {
    const amount = Number(quantity);
    if (!Number.isInteger(amount) || amount <= 0) return res.status(400).json({ message: 'Quantity must be a positive integer' });
    change = ['remove', 'sale'].includes(type) ? -amount : amount;
  }
  const current = await Product.findById(productId);
  if (!current) return res.status(404).json({ message: 'Product not found' });
  const previousStock = current.stock;
  newStock = newStock === undefined ? previousStock + change : newStock;
  if (newStock < 0) return res.status(409).json({ message: 'Insufficient stock' });
  const stockChange = newStock - previousStock;
  const updated = await Product.findOneAndUpdate(
    { _id: productId, stock: previousStock },
    { $set: { stock: newStock } },
    { new: true, runValidators: true },
  );
  if (!updated) return res.status(409).json({ message: 'Stock changed concurrently; retry the adjustment' });
  movementType = type === 'add' || type === 'purchase' ? 'purchase' : type === 'remove' || type === 'sale' ? 'sale' : 'adjustment';
  let movement;
  try {
    movement = await StockMovement.create({
      product: updated.id, type: movementType, quantity: Math.abs(stockChange), previousStock, newStock,
      reason: reason || type, note: notes || note || '', reference, createdBy: req.user.id,
    });
  } catch (error) {
    await Product.updateOne({ _id: updated.id, stock: newStock }, { $set: { stock: previousStock } });
    throw error;
  }
  res.status(201).json({ data: { product: updated, movement } });
});

exports.inventoryReport = asyncHandler(async (req, res) => {
  const { page, limit, skip } = require('../utils/api').pagination(req.query);
  const filter = { isActive: true };
  if (req.query.brand) filter.brand = req.query.brand;
  if (req.query.category && validId(req.query.category)) filter.category = req.query.category;
  if (req.query.stockStatus === 'low-stock' || req.query.lowStock === 'true') {
    filter.$expr = { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$minStock'] }] };
  } else if (req.query.stockStatus === 'out-of-stock' || req.query.outOfStock === 'true') {
    filter.stock = { $lte: 0 };
  } else if (req.query.stockStatus === 'in-stock') {
    filter.$expr = { $gt: ['$stock', '$minStock'] };
  }
  const [stock, summary, lowStock, movements, rows, total] = await Promise.all([
    Product.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, units: { $sum: '$stock' }, costValue: { $sum: { $multiply: ['$stock', '$costPrice'] } }, retailValue: { $sum: { $multiply: ['$stock', '$sellingPrice'] } } } },
    ]),
    Product.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: null, totalProducts: { $sum: 1 }, inStock: { $sum: { $cond: [{ $gt: ['$stock', '$minStock'] }, 1, 0] } }, lowStock: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$minStock'] }] }, 1, 0] } }, outOfStock: { $sum: { $cond: [{ $lte: ['$stock', 0] }, 1, 0] } } } },
    ]),
    Product.find({ isActive: true, $expr: { $lte: ['$stock', '$minStock'] } }).populate('category', 'name').select('name sku stock minStock category brand availabilityStatus'),
    StockMovement.aggregate([{ $group: { _id: '$type', movements: { $sum: 1 }, quantity: { $sum: '$quantity' } } }]),
    Product.find(filter).populate('category', 'name').populate('supplier', 'name companyName').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  res.json({ data: rows, summary: { ...(summary[0] || { totalProducts: 0, inStock: 0, lowStock: 0, outOfStock: 0 }), valuation: stock[0] || { units: 0, costValue: 0, retailValue: 0 }, lowStockProducts: lowStock, movements }, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

