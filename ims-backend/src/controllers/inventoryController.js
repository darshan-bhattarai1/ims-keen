const { Product, StockMovement, User, Settings, asyncHandler, sendPage, pagination, validId } = require('./shared');
const Notification = require('../models/Notification');

exports.listMovements = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.product && validId(req.query.product)) filter.product = req.query.product;
  if (req.query.productId && validId(req.query.productId)) filter.product = req.query.productId;
  if (req.query.variantId && validId(req.query.variantId)) filter.variantId = req.query.variantId;
  if (req.query.type) filter.type = req.query.type;
  if (req.query.reason) filter.reason = req.query.reason;
  return sendPage(res, req.query, filter, StockMovement, null, [
    { path: 'product', select: 'name sku' }, { path: 'createdBy', select: 'name email' },
  ]);
});

exports.adjustStock = asyncHandler(async (req, res) => {
  const { productId: requestedProductId, product, variantId, type, quantity, delta, reason, notes, note, reference, unitCost } = req.body;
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
  const variant = variantId ? current.variants.id(variantId) : null;
  if (variantId && !variant) return res.status(404).json({ message: 'Variant not found for this product' });
  if (current.variants.length && !variantId) return res.status(400).json({ message: 'A variant is required for this product' });
  const previousStock = variant ? variant.stock : current.stock;
  newStock = newStock === undefined ? previousStock + change : newStock;
  if (newStock < 0) return res.status(409).json({ message: 'Insufficient stock' });
  const stockChange = newStock - previousStock;
  const updated = variant
    ? await Product.findOneAndUpdate(
      { _id: productId, variants: { $elemMatch: { _id: variantId, stock: previousStock } } },
      { $set: { 'variants.$.stock': newStock } },
      { new: true, runValidators: true },
    )
    : await Product.findOneAndUpdate(
      { _id: productId, stock: previousStock, 'variants.0': { $exists: false } },
      { $set: { stock: newStock } },
      { new: true, runValidators: true },
    );
  if (!updated) return res.status(409).json({ message: 'Stock changed concurrently; retry the adjustment' });
  movementType = type === 'add' || type === 'purchase' ? 'purchase' : type === 'remove' || type === 'sale' ? 'sale' : 'adjustment';
  let movement;
  try {
    movement = await StockMovement.create({
      product: updated.id, variantId: variant?.id || null, variantSku: variant?.sku || '', variantLabel: variant?.label || '',
      type: movementType, quantity: Math.abs(stockChange), previousStock, newStock,
      reason: reason || type, note: notes || note || '', reference, unitCost, createdBy: req.user.id,
    });
  } catch (error) {
    if (variant) {
      await Product.updateOne(
        { _id: updated.id, variants: { $elemMatch: { _id: variantId, stock: newStock } } },
        { $set: { 'variants.$.stock': previousStock } },
      );
    } else await Product.updateOne({ _id: updated.id, stock: newStock }, { $set: { stock: previousStock } });
    throw error;
  }
  const lowStockLevel = variant ? variant.lowStockLevel : updated.minStock;
  if (previousStock > lowStockLevel && newStock <= lowStockLevel) {
    try {
      const settings = await Settings.findOne({ key: 'store' }).select('notifications.lowStock');
      if (settings?.notifications?.lowStock) {
        const administrators = await User.find({ role: 'admin', isActive: true }).select('_id');
        if (administrators.length) await Notification.insertMany(administrators.map((administrator) => ({
          user: administrator.id,
          type: 'system',
          message: `${updated.name}${variant ? ` (${variant.label})` : ''} is at or below its reorder threshold`,
          resourceId: updated.id,
        })));
      }
    } catch (error) {
      console.error('Stock was adjusted, but low-stock notifications could not be sent:', error);
    }
  }
  res.status(201).json({ data: { product: updated, movement } });
});

exports.inventoryReport = asyncHandler(async (req, res) => {
  const { page, limit, skip } = require('../utils/api').pagination(req.query);
  const filter = { isActive: true };
  if (req.query.brand) filter.brand = req.query.brand;
  if (req.query.category && validId(req.query.category)) filter.category = req.query.category;
  const [products, movements] = await Promise.all([
    Product.find(filter).populate('category', 'name').sort({ createdAt: -1 }).lean(),
    StockMovement.aggregate([{ $group: { _id: '$type', movements: { $sum: 1 }, quantity: { $sum: '$quantity' } } }]),
  ]);
  const rows = products.flatMap((product) => (product.variants?.length ? product.variants.map((variant) => ({
    ...product,
    variantId: variant._id,
    variantLabel: variant.label,
    variantSku: variant.sku,
    sku: variant.sku,
    stock: variant.stock,
    minStock: variant.lowStockLevel,
    costPrice: variant.costPrice,
    sellingPrice: variant.price,
  })) : [{ ...product, variantId: null, variantLabel: '', variantSku: '', minStock: product.minStock }]));
  const lowStock = rows.filter((row) => row.stock <= (row.minStock || 0));
  const matchingRows = rows.filter((row) => {
    if (req.query.stockStatus === 'low-stock' || req.query.lowStock === 'true') return row.stock > 0 && row.stock <= (row.minStock || 0);
    if (req.query.stockStatus === 'out-of-stock' || req.query.outOfStock === 'true') return row.stock <= 0;
    if (req.query.stockStatus === 'in-stock') return row.stock > (row.minStock || 0);
    return true;
  });
  const data = matchingRows.slice(skip, skip + limit);
  const total = matchingRows.length;
  const valuation = rows.reduce((summary, row) => {
    summary.units += row.stock || 0;
    summary.costValue += (row.stock || 0) * (row.costPrice || 0);
    summary.retailValue += (row.stock || 0) * (row.sellingPrice || 0);
    return summary;
  }, { units: 0, costValue: 0, retailValue: 0 });
  const summary = {
    totalProducts: products.length,
    inStock: rows.filter((row) => row.stock > (row.minStock || 0)).length,
    lowStock: rows.filter((row) => row.stock > 0 && row.stock <= (row.minStock || 0)).length,
    outOfStock: rows.filter((row) => row.stock <= 0).length,
  };
  res.json({
    data,
    summary: { ...summary, valuation, lowStockProducts: lowStock, movements },
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

