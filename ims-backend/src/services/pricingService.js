const Campaign = require('../models/Campaign');

async function campaignDiscounts(products, now = new Date()) {
  const ids = products.map((product) => product._id || product.id);
  if (!ids.length) return new Map();
  const campaigns = await Campaign.find({
    products: { $in: ids },
    isActive: true,
    startsAt: { $lte: now },
    endsAt: { $gt: now },
    percentDiscount: { $gt: 0 },
  }).select('products percentDiscount');
  const discounts = new Map();
  for (const campaign of campaigns) {
    for (const productId of campaign.products) {
      const key = String(productId);
      discounts.set(key, Math.max(discounts.get(key) || 0, campaign.percentDiscount));
    }
  }
  return discounts;
}

function priceAfterDiscount(price, percentDiscount = 0) {
  return Math.round(price * (1 - percentDiscount / 100) * 100) / 100;
}

function applyProductPricing(product, discount = 0) {
  const value = product.toObject ? product.toObject() : { ...product };
  value.sellingPrice = priceAfterDiscount(value.sellingPrice, discount);
  value.variants = (value.variants || []).map((variant) => ({
    ...variant,
    price: priceAfterDiscount(variant.price, discount),
  }));
  return value;
}

function orderUnitPrice(product, discount = 0, variant = null) {
  return priceAfterDiscount(variant?.price ?? product.sellingPrice, discount);
}

module.exports = { campaignDiscounts, applyProductPricing, orderUnitPrice, priceAfterDiscount };
