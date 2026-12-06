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

async function deductStock(productId, quantity) {
  return Product.findOneAndUpdate(
    { _id: productId, stock: { $gte: quantity } },
    { $inc: { stock: -quantity } },
    { new: true },
  );
}

module.exports = { calculateOrderTotals, deductStock };
