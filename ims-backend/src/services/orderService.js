const Product = require('../models/Product');
const Order = require('../models/Order');

function calculateOrderTotals(items, { discount = 0, tax = 0 } = {}) {
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const safeDiscount = Math.max(0, Number(discount) || 0);
  const safeTax = Math.max(0, Number(tax) || 0);
  if (safeDiscount > subtotal) {
    throw Object.assign(new Error('Discount cannot exceed subtotal'), { status: 400 });
  }
  return { subtotal, discount: safeDiscount, tax: safeTax, total: subtotal - safeDiscount + safeTax };
}

function resolveVariant(product, variantId) {
  const variants = product.variants || [];
  if (!variants.length) {
    if (variantId && String(variantId) !== String(product._id || product.id)) return null;
    return {
      _id: product._id || product.id,
      sku: product.sku,
      label: 'Default',
      price: product.sellingPrice,
      costPrice: product.costPrice,
      stock: product.stock,
      lowStockLevel: product.minStock,
      isActive: product.status !== 'draft' && product.isActive !== false,
      legacy: true,
    };
  }
  const variant = variantId
    ? variants.find((candidate) => String(candidate._id) === String(variantId))
    : null;
  return variant || null;
}

async function deductStock(productId, quantity, variantId) {
  if (variantId) {
    return Product.findOneAndUpdate(
      { _id: productId, variants: { $elemMatch: { _id: variantId, isActive: true, stock: { $gte: quantity } } } },
      { $inc: { 'variants.$.stock': -quantity } },
      { new: true },
    );
  }
  return Product.findOneAndUpdate(
    { _id: productId, stock: { $gte: quantity }, 'variants.0': { $exists: false } },
    { $inc: { stock: -quantity } },
    { new: true },
  );
}

async function restoreStock(productId, quantity, variantId) {
  if (variantId) {
    return Product.findOneAndUpdate(
      { _id: productId, 'variants._id': variantId },
      { $inc: { 'variants.$.stock': quantity } },
      { new: true },
    );
  }
  return Product.findByIdAndUpdate(productId, { $inc: { stock: quantity } }, { new: true });
}

module.exports = { calculateOrderTotals, deductStock, restoreStock, resolveVariant };
