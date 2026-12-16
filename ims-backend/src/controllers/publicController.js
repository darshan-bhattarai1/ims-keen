const { z } = require('zod');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Delivery = require('../models/Delivery');
const Campaign = require('../models/Campaign');
const Settings = require('../models/Settings');
const Feedback = require('../models/Feedback');
const asyncHandler = require('../utils/asyncHandler');
const { escapeRegex } = require('../utils/api');
const { campaignDiscounts, applyProductPricing } = require('../services/pricingService');

const publicProductQuery = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  brand: z.enum(['NK Gold', 'Action Flame']).optional(),
  sort: z.enum(['newest', 'name']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

async function productReviewSummaries(products) {
  const ids = products.map((product) => product._id || product.id);
  if (!ids.length) return new Map();
  const rows = await Feedback.aggregate([
    { $match: { status: { $in: ['published', 'visible'] }, $or: [{ product: { $in: ids } }, { order: { $ne: null } }] } },
    { $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'orderInfo' } },
    { $set: {
      productIds: {
        $cond: [
          { $ne: ['$product', null] },
          ['$product'],
          { $map: { input: { $ifNull: [{ $arrayElemAt: ['$orderInfo.items', 0] }, []] }, as: 'item', in: '$$item.product' } },
        ],
      },
    } },
    { $unwind: '$productIds' },
    { $match: { productIds: { $in: ids } } },
    { $group: {
      _id: { feedback: '$_id', product: '$productIds' },
      rating: { $first: '$rating' },
      comment: { $first: '$comment' },
      createdAt: { $first: '$createdAt' },
    } },
    { $sort: { createdAt: -1 } },
    { $group: {
      _id: '$_id.product',
      averageRating: { $avg: '$rating' },
      count: { $sum: 1 },
      reviews: { $push: { rating: '$rating', comment: '$comment', createdAt: '$createdAt' } },
    } },
  ]);
  return new Map(rows.map((row) => [String(row._id), {
    averageRating: Math.round(row.averageRating * 100) / 100,
    count: row.count,
    reviews: row.reviews
      .filter((review) => String(review.comment || '').trim())
      .slice(0, 5)
      .map(({ rating, comment, createdAt }) => ({ rating, comment, createdAt })),
  }]));
}

function publicProduct(product, reviews = { averageRating: 0, count: 0, reviews: [] }) {
  const category = product.category && typeof product.category === 'object'
    ? { id: String(product.category._id), name: product.category.name, slug: slug(product.category.name) }
    : null;
  const variants = product.variants?.length
    ? product.variants.filter((variant) => variant.isActive !== false)
    : [{ _id: product._id, label: 'Default', attributes: {}, stock: product.stock, lowStockLevel: product.minStock }];
  const variantPrices = variants.map((variant) => Number(variant.price)).filter(Number.isFinite);
  const productPrice = product.variants?.length && variantPrices.length
    ? Math.min(...variantPrices)
    : Number(product.sellingPrice) || (variantPrices.length ? Math.min(...variantPrices) : 0);
  const totalStock = variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0);
  return {
    id: String(product._id),
    name: product.name,
    sku: product.sku,
    description: product.description,
    images: product.images?.length ? product.images : product.imageUrl ? [product.imageUrl] : [],
    brand: product.brand,
    sellingPrice: Number.isFinite(productPrice) ? productPrice : 0,
    discountPercent: product.discountPercent || 0,
    featured: Boolean(product.featured || product.isFeatured),
    isNew: Boolean(product.isNewArrival),
    unit: product.unit,
    category,
    shortDescription: product.shortDescription,
    highlights: product.highlights,
    specs: product.specs,
    warrantyMonths: product.warrantyMonths,
    careInstructions: product.careInstructions,
    returnPolicyNote: product.returnPolicyNote,
    deliveryNote: product.deliveryNote,
    vatIncluded: product.vatIncluded,
    variants: variants.map((variant) => {
      const variantStock = Number(variant.stock || 0);
      return {
        id: String(variant._id),
        label: variant.label,
        attributes: variant.attributes || {},
        sku: variant.sku || product.sku,
        price: variant.price ?? product.sellingPrice,
        image: variant.image || '',
        stockLabel: variantStock <= 0 ? 'out of stock' : variantStock <= (variant.lowStockLevel || 0) ? 'low stock' : 'in stock',
      };
    }),
    tags: product.tags,
    originCountry: product.originCountry,
    availabilityStatus: product.availabilityStatus,
    reviews,
    stockLabel: totalStock <= 0 ? 'out of stock' : totalStock <= (product.minStock || 0) ? 'low stock' : 'in stock',
  };
}

function slug(value) {
  return String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function paginationForPublicCatalog(page, requestedLimit) {
  const limit = requestedLimit;
  const skip = (page - 1) * limit;
  return { skip, limit };
}

async function productFilter(query) {
  const filter = { isActive: true, $and: [{ $or: [{ status: 'active' }, { status: { $exists: false } }] }] };
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), 'i');
    filter.$and.push({ $or: [{ name: search }, { brand: search }, { description: search }, { tags: search }] });
  }
  if (query.brand) filter.brand = query.brand;
  if (query.category) {
    let category;
    if (/^[a-f\d]{24}$/i.test(query.category)) {
      category = await Category.findOne({ _id: query.category, isActive: true });
    } else {
      const requestedSlug = slug(query.category);
      const activeCategories = await Category.find({ isActive: true }).select('name');
      category = activeCategories.find((item) => slug(item.name) === requestedSlug);
    }
    if (!category) return null;
    filter.category = category._id;
  }
  return filter;
}

async function productList(filter, sort, page, requestedLimit) {
  const total = await Product.countDocuments(filter);
  const window = paginationForPublicCatalog(page, requestedLimit);
  const sortBy = sort === 'name' ? { name: 1 } : { createdAt: -1, _id: -1 };
  const products = window.limit ? await Product.find(filter).populate('category', 'name').sort(sortBy).skip(window.skip).limit(window.limit) : [];
  const reviews = await productReviewSummaries(products);
  const discounts = await campaignDiscounts(products);
  return {
    data: products.map((product) => {
      const discount = discounts.get(String(product.id)) || 0;
      const pricedProduct = applyProductPricing(product, discount);
      pricedProduct.discountPercent = discount;
      return publicProduct(pricedProduct, reviews.get(String(product.id)));
    }),
    pagination: { page, limit: window.limit, total, pages: Math.ceil(total / window.limit) },
    limitReached: false,
  };
}

exports.listProducts = asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const filter = await productFilter(query);
  if (!filter) return res.json({ data: [], pagination: { page: query.page, limit: 0, total: 0, pages: 0 }, limitReached: false });
  res.json(await productList(filter, query.sort, query.page, query.limit));
});

exports.getProduct = asyncHandler(async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Product not found' });
  const product = await Product.findOne({
    _id: req.params.id,
    isActive: true,
    $or: [{ status: 'active' }, { status: { $exists: false } }],
  }).populate('category', 'name');
  if (!product) return res.status(404).json({ message: 'Product not found' });
  const reviews = await productReviewSummaries([product]);
  const discounts = await campaignDiscounts([product]);
  const discount = discounts.get(String(product.id)) || 0;
  const pricedProduct = applyProductPricing(product, discount);
  pricedProduct.discountPercent = discount;
  res.json({ data: publicProduct(pricedProduct, reviews.get(String(product.id))) });
});

exports.categories = asyncHandler(async (_req, res) => {
  const rows = await Category.find({ isActive: true }).select('name imageUrl').sort({ name: 1 }).lean();
  res.json({ data: rows.map((row) => ({ id: String(row._id), name: row.name, slug: slug(row.name), image: row.imageUrl })) });
});

exports.brands = (_req, res) => res.json({ data: [{ name: 'NK Gold', slug: 'nk-gold' }, { name: 'Action Flame', slug: 'action-flame' }] });

exports.newProducts = asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const since = new Date(Date.now() - 30 * 86400000);
  const filter = await productFilter(query);
  if (!filter) return res.json({ data: [], pagination: { page: query.page, limit: 0, total: 0, pages: 0 }, limitReached: false });
  filter.$and = [...(filter.$and || []), { $or: [{ isNewArrival: true }, { createdAt: { $gte: since } }] }];
  if (filter.$or) {
    filter.$and.push({ $or: filter.$or });
    delete filter.$or;
  }
  res.json(await productList(filter, 'newest', query.page, query.limit));
});

exports.topSales = asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const quantities = await Order.aggregate([
    { $match: { status: 'delivered' } },
    { $unwind: '$items' },
    { $group: { _id: '$items.product', unitsSold: { $sum: '$items.quantity' } } },
    { $sort: { unitsSold: -1, _id: 1 } },
  ]);
  const byId = new Map(quantities.map((row, index) => [String(row._id), { unitsSold: row.unitsSold, index }]));
  const filter = await productFilter(query);
  if (!filter) return res.json({ data: [], pagination: { page: query.page, limit: 0, total: 0, pages: 0 }, limitReached: false });
  filter._id = { $in: quantities.map((row) => row._id) };
  const products = await Product.find(filter).populate('category', 'name');
  products.sort((left, right) => (byId.get(String(left.id))?.index ?? Infinity) - (byId.get(String(right.id))?.index ?? Infinity));
  const window = paginationForPublicCatalog(query.page, query.limit);
  const selected = products.slice(window.skip, window.skip + window.limit);
  const reviews = await productReviewSummaries(selected);
  const discounts = await campaignDiscounts(selected);
  res.json({
    data: selected.map((product) => {
      const discount = discounts.get(String(product.id)) || 0;
      const pricedProduct = applyProductPricing(product, discount);
      pricedProduct.discountPercent = discount;
      return publicProduct(pricedProduct, reviews.get(String(product.id)));
    }),
    pagination: { page: query.page, limit: window.limit, total: products.length, pages: Math.ceil(products.length / window.limit) },
    limitReached: false,
  });
});

exports.topProducts = asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const filter = await productFilter(query);
  if (!filter) return res.json({ data: [], pagination: { page: query.page, limit: 0, total: 0, pages: 0 }, limitReached: false });
  filter.$or = [...(filter.$or || []), { isFeatured: true }, { featured: true }];
  res.json(await productList(filter, 'newest', query.page, query.limit));
});

exports.campaigns = asyncHandler(async (_req, res) => {
  const now = new Date();
  const data = await Campaign.find({ isActive: true, startsAt: { $lte: now }, endsAt: { $gt: now } })
    .select('title bannerImage startsAt endsAt percentDiscount').sort({ startsAt: 1 }).lean();
  res.json({ data: data.map(({ _id, ...campaign }) => ({ id: String(_id), ...campaign })) });
});

exports.currency = asyncHandler(async (_req, res) => {
  const settings = await Settings.findOneAndUpdate({ key: 'store' }, { $setOnInsert: { key: 'store' } }, { new: true, upsert: true });
  const advertisedIds = settings.advertisedProducts?.length
    ? settings.advertisedProducts.map(String)
    : settings.advertisedProduct ? [String(settings.advertisedProduct)] : [];
  let advertisements = [];
  if (advertisedIds.length) {
    const products = await Product.find({ _id: { $in: advertisedIds }, isActive: true }).populate('category', 'name');
    const productById = new Map(products.map((product) => [String(product.id), product]));
    const activeProducts = advertisedIds.map((id) => productById.get(id)).filter(Boolean);
    const reviews = await productReviewSummaries(activeProducts);
    const discounts = await campaignDiscounts(activeProducts);
    advertisements = activeProducts.map((product) => {
      const discount = discounts.get(String(product.id)) || 0;
      const pricedProduct = applyProductPricing(product, discount);
      pricedProduct.discountPercent = discount;
      return publicProduct(pricedProduct, reviews.get(String(product.id)));
    });
  }
  const sponsoredAds = (settings.sponsoredAds || []).map((ad) => ({
    id: String(ad._id),
    title: ad.title,
    description: ad.description || '',
    imageUrl: ad.imageUrl,
    linkUrl: ad.linkUrl || '',
  }));
  res.json({
    data: settings.currencyRates,
    companyName: settings.companyName || 'NK Gupta Stores',
    advertisements,
    advertisement: advertisements[0] || null,
    sponsoredAds,
    supportPhone: settings.phone || '',
    businessHours: settings.businessHours || '',
  });
});

exports.legalDocuments = asyncHandler(async (_req, res) => {
  const settings = await Settings.findOne({ key: 'store' }).select('legalDocuments').lean();
  res.json({ data: settings?.legalDocuments || {} });
});

exports.trackOrder = asyncHandler(async (req, res) => {
  const { orderNumber, phoneOrEmail } = req.body;
  const order = await Order.findOne({ orderNumber: new RegExp(`^${escapeRegex(orderNumber)}$`, 'i') }).populate('customer', 'email phone');
  if (!order?.customer) return res.status(404).json({ message: 'Order not found' });
  const delivery = await Delivery.findOne({ order: order.id }).select('phone').lean();
  const lookup = String(phoneOrEmail).trim();
  const emailMatches = lookup.includes('@') && order.customer.email.toLowerCase() === lookup.toLowerCase();
  const digits = lookup.replace(/\D/g, '');
  const phoneMatches = digits.length >= 7 && [order.customer.phone, delivery?.phone]
    .filter(Boolean)
    .some((candidate) => {
      const target = String(candidate).replace(/\D/g, '');
      if (!target) return false;
      if (target === digits) return true;
      return digits.length >= 10 && target.length >= 10 && target.slice(-10) === digits.slice(-10);
    });
  if (!emailMatches && !phoneMatches) return res.status(404).json({ message: 'Order not found' });
  const timeline = order.timeline?.length ? order.timeline.map((event) => ({ status: event.status, createdAt: event.createdAt }))
    : [{ status: 'pending', createdAt: order.createdAt }, ...(order.status !== 'pending' ? [{ status: order.status, createdAt: order.updatedAt }] : [])];
  res.json({ data: { status: order.status, timeline } });
});

exports.publicProduct = publicProduct;
exports.publicProductQuery = publicProductQuery;
