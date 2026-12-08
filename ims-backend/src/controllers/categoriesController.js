const { Category, Product, asyncHandler, escapeRegex, pagination } = require('./shared');

exports.listCategories = asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { isActive: true };
  if (req.query.search) filter.name = new RegExp(escapeRegex(req.query.search), 'i');
  const { page, limit, skip } = require('../utils/api').pagination(req.query);
  const [categories, total] = await Promise.all([
    Category.find(filter).sort({ name: 1 }).skip(skip).limit(limit),
    Category.countDocuments(filter),
  ]);
  const data = await Promise.all(categories.map(async (category) => ({
    ...category.toObject(),
    productCount: await Product.countDocuments({ category: category._id, isActive: true }),
  })));
  res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

exports.createCategory = asyncHandler(async (req, res) => {
  if (!req.body.name) return res.status(400).json({ message: 'Category name is required' });
  const data = await Category.create({ name: req.body.name, description: req.body.description, imageUrl: req.body.imageUrl });
  res.status(201).json({ data });
});

exports.updateCategory = asyncHandler(async (req, res) => {
  const patch = {};
  for (const key of ['name', 'description', 'imageUrl', 'isActive']) {
    if (req.body[key] !== undefined) patch[key] = req.body[key];
  }
  const data = await Category.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true, runValidators: true });
  if (!data) return res.status(404).json({ message: 'Category not found' });
  res.json({ data });
});

exports.deleteCategory = asyncHandler(async (req, res) => {
  const used = await Product.exists({ category: req.params.id, isActive: true });
  if (used) return res.status(409).json({ message: 'Cannot delete a category with active products' });
  const data = await Category.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
  if (!data) return res.status(404).json({ message: 'Category not found' });
  res.json({ data, message: 'Category deactivated' });
});
