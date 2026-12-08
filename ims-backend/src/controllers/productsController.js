const { Product, StockMovement, asyncHandler, escapeRegex, validId } = require('./shared');
const { pagination } = require('../utils/api');
const { campaignDiscounts, applyProductPricing } = require('../services/pricingService');

function stockLabelFor(stock, lowStockLevel = 0) {
  const count = Number(stock || 0);
  return count <= 0 ? 'out of stock' : count <= (lowStockLevel || 0) ? 'low stock' : 'in stock';
}

function priceSafeProduct(product, role) {
  const value = product.toObject ? product.toObject() : { ...product };
  if (role !== 'admin') {
    const variants = (value.variants || []).filter((variant) => variant.isActive !== false);
    const totalStock = variants.length
      ? variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)
      : Number(value.stock || 0);
    value.stockLabel = stockLabelFor(totalStock, value.minStock);
    delete value.costPrice;
    delete value.stock;
    delete value.minStock;
    value.variants = variants.map(({ costPrice, stock, lowStockLevel, barcode, ...variant }) => ({
      ...variant,
      stockLabel: stockLabelFor(stock, lowStockLevel),
    }));
  }
  value.featured = Boolean(value.featured || value.isFeatured);
  value.isNew = Boolean(value.isNew || value.isNewArrival);
  return value;
}

function visibleProductFilter(role) {
  return role === 'admin' ? {} : { isActive: true, $or: [{ status: 'active' }, { status: { $exists: false } }] };
}

function stockStatusExpression(stockStatus) {
  const effectiveStock = {
    $cond: [
      { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
      { $sum: '$variants.stock' },
      '$stock',
    ],
  };
  const effectiveMin = {
    $cond: [
      { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
      { $max: '$variants.lowStockLevel' },
      '$minStock',
    ],
  };
  if (stockStatus === 'low-stock') {
    return { $and: [{ $gt: [effectiveStock, 0] }, { $lte: [effectiveStock, effectiveMin] }] };
  }
  if (stockStatus === 'out-of-stock') {
    return { $lte: [effectiveStock, 0] };
  }
  if (stockStatus === 'in-stock') {
    return { $gt: [effectiveStock, effectiveMin] };
  }
  return null;
}

exports.listProducts = asyncHandler(async (req, res) => {
  const filter = visibleProductFilter(req.user.role);
  if (req.query.category && validId(req.query.category)) filter.category = req.query.category;
  if (req.query.brand) filter.brand = req.query.brand;
  const requestedStockStatus = req.query.lowStock === 'true' ? 'low-stock' : req.query.stockStatus;
  const stockExpr = stockStatusExpression(requestedStockStatus);
  if (stockExpr) filter.$expr = stockExpr;
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: search }, { sku: search }, { description: search }];
  }
  const { page, limit, skip } = pagination(req.query);
  const [products, total] = await Promise.all([
    Product.find(filter).populate('category', 'name').sort({ createdAt: -1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  const discounts = req.user.role === 'customer' ? await campaignDiscounts(products) : new Map();
  const data = products.map((product) => priceSafeProduct(applyProductPricing(product, discounts.get(String(product.id)) || 0), req.user.role));
  res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

exports.getProduct = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id, ...visibleProductFilter(req.user.role) };
  const data = await Product.findOne(filter).populate('category', 'name');
  if (!data) return res.status(404).json({ message: 'Product not found' });
  const discounts = req.user.role === 'customer' ? await campaignDiscounts([data]) : new Map();
  res.json({ data: priceSafeProduct(applyProductPricing(data, discounts.get(String(data.id)) || 0), req.user.role) });
});

exports.createProduct = asyncHandler(async (req, res) => {
  const initialStock = Number(req.body.stock || 0);
  if (!Number.isInteger(initialStock) || initialStock < 0) return res.status(400).json({ message: 'Stock must be a non-negative integer' });
  const input = { ...req.body };
  if (input.featured !== undefined) input.isFeatured = input.featured;
  if (input.isNew !== undefined) input.isNewArrival = input.isNew;
  const data = await Product.create({ ...input, costPrice: input.costPrice ?? 0, sellingPrice: input.sellingPrice ?? 0, stock: initialStock });
  if (initialStock > 0) await StockMovement.create({
    product: data.id, type: 'purchase', quantity: initialStock, previousStock: 0, newStock: initialStock,
    reason: 'initial stock', note: 'Initial product stock', createdBy: req.user.id,
  });
  const stockedVariants = data.variants.filter((variant) => variant.stock > 0);
  if (stockedVariants.length) await StockMovement.insertMany(stockedVariants.map((variant) => ({
    product: data.id, variantId: variant.id, variantSku: variant.sku, variantLabel: variant.label,
    type: 'purchase', quantity: variant.stock, previousStock: 0, newStock: variant.stock,
    unitCost: variant.costPrice, reason: 'initial stock', note: 'Initial variant stock', createdBy: req.user.id,
  })));
  res.status(201).json({ data });
});

exports.updateProduct = asyncHandler(async (req, res) => {
  const data = await Product.findById(req.params.id);
  if (!data) return res.status(404).json({ message: 'Product not found' });
  const before = data.toObject();
  for (const [key, value] of Object.entries(req.body)) data[key] = value;
  if (req.body.featured !== undefined) data.isFeatured = req.body.featured;
  if (req.body.isFeatured !== undefined) data.featured = req.body.isFeatured;
  if (req.body.isNew !== undefined) data.isNewArrival = req.body.isNew;
  await data.save();
  if (req.body.variants) {
    const previousById = new Map((before.variants || []).map((variant) => [String(variant._id), variant]));
    const previousBySku = new Map((before.variants || []).map((variant) => [variant.sku, variant]));
    const movements = data.variants.map((variant) => {
      const previous = previousById.get(String(variant._id)) || previousBySku.get(variant.sku);
      const previousStock = previous?.stock || 0;
      const change = variant.stock - previousStock;
      if (!change) return null;
      return {
        product: data.id, variantId: variant.id, variantSku: variant.sku, variantLabel: variant.label,
        type: change > 0 ? 'purchase' : 'adjustment', quantity: Math.abs(change),
        previousStock, newStock: variant.stock, unitCost: variant.costPrice,
        reason: 'variant stock adjustment', note: 'Variant stock changed through product update', createdBy: req.user.id,
      };
    }).filter(Boolean);
    if (movements.length) await StockMovement.insertMany(movements);
  } else if (!data.variants.length && req.body.stock !== undefined && data.stock !== before.stock) {
    const change = data.stock - before.stock;
    await StockMovement.create({
      product: data.id,
      type: change > 0 ? 'purchase' : 'adjustment',
      quantity: Math.abs(change),
      previousStock: before.stock,
      newStock: data.stock,
      unitCost: data.costPrice,
      reason: 'product stock adjustment',
      note: 'Stock changed through product update',
      createdBy: req.user.id,
    });
  }
  await data.populate('category', 'name');
  res.json({ data });
});

exports.deleteProduct = asyncHandler(async (req, res) => {
  const data = await Product.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!data) return res.status(404).json({ message: 'Product not found' });
  res.json({ data, message: 'Product deactivated' });
});
