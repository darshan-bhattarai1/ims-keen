const { Product, StockMovement, asyncHandler, sendPage, escapeRegex, validId } = require('./shared');

exports.listProducts = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role !== 'admin') filter.isActive = true;
  if (req.query.category && validId(req.query.category)) filter.category = req.query.category;
  if (req.query.brand) filter.brand = req.query.brand;
  if (req.query.lowStock === 'true' || req.query.stockStatus === 'low-stock') filter.$expr = { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$minStock'] }] };
  if (req.query.stockStatus === 'out-of-stock') filter.stock = { $lte: 0 };
  if (req.query.stockStatus === 'in-stock') filter.$expr = { $gt: ['$stock', '$minStock'] };
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: search }, { sku: search }, { description: search }];
  }
  if (req.user.role === 'admin' && req.query.supplier && validId(req.query.supplier)) filter.supplier = req.query.supplier;
  if (req.user.role === 'supplier') filter.supplier = req.user.id;
  const projection = req.user.role === 'admin' ? null
    : req.user.role === 'customer' ? '-costPrice -supplier' : '-costPrice';
  const populate = [{ path: 'category', select: 'name' }];
  if (req.user.role !== 'customer') populate.push({ path: 'supplier', select: 'name companyName' });
  return sendPage(res, req.query, filter, Product, projection, populate);
});

exports.getProduct = asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role === 'customer') filter.isActive = true;
  if (req.user.role === 'supplier') {
    filter.isActive = true;
    filter.supplier = req.user.id;
  }
  const projection = req.user.role === 'admin' ? null
    : req.user.role === 'customer' ? '-costPrice -supplier' : '-costPrice';
  let query = Product.findOne(filter, projection).populate('category', 'name');
  if (req.user.role !== 'customer') query = query.populate('supplier', 'name companyName');
  const data = await query;
  if (!data) return res.status(404).json({ message: 'Product not found' });
  res.json({ data });
});

exports.createProduct = asyncHandler(async (req, res) => {
  const { name, sku, category, costPrice, sellingPrice, brand } = req.body;
  if (!name || !sku || !category || costPrice === undefined || sellingPrice === undefined || !['NK Gold', 'Action Flame'].includes(brand)) {
    return res.status(400).json({ message: 'Name, SKU, category, brand, cost price and selling price are required' });
  }
  const initialStock = Number(req.body.stock || 0);
  if (!Number.isInteger(initialStock) || initialStock < 0) return res.status(400).json({ message: 'Stock must be a non-negative integer' });
  const data = await Product.create({ ...req.body, stock: initialStock, supplier: req.body.supplier || null });
  if (initialStock > 0) await StockMovement.create({
    product: data.id, type: 'purchase', quantity: initialStock, previousStock: 0, newStock: initialStock,
    reason: 'initial stock', note: 'Initial product stock', createdBy: req.user.id,
  });
  res.status(201).json({ data });
});

exports.updateProduct = asyncHandler(async (req, res) => {
  const patch = {};
  for (const key of ['name', 'sku', 'description', 'category', 'supplier', 'brand', 'unit', 'costPrice', 'sellingPrice', 'minStock', 'minOrderQuantity', 'availabilityStatus', 'imageUrl', 'isActive']) {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  }
  const data = await Product.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true })
    .populate('category', 'name').populate('supplier', 'name companyName');
  if (!data) return res.status(404).json({ message: 'Product not found' });
  res.json({ data });
});

exports.deleteProduct = asyncHandler(async (req, res) => {
  const data = await Product.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!data) return res.status(404).json({ message: 'Product not found' });
  res.json({ data, message: 'Product deactivated' });
});
