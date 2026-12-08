require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const Product = require('./models/Product');

async function migrateVariants() {
  await connectDB();
  let migrated = 0;
  try {
    const cursor = Product.find({ $or: [{ variants: { $exists: false } }, { variants: { $size: 0 } }] }).cursor();
    for await (const product of cursor) {
      const collision = await Product.exists({
        _id: { $ne: product._id },
        'variants.sku': product.sku,
      });
      if (collision) throw new Error(`Cannot migrate ${product.sku}: its SKU is already used by another variant`);
      await Product.updateOne(
        { _id: product._id, $or: [{ variants: { $exists: false } }, { variants: { $size: 0 } }] },
        {
          $set: {
            variants: [{
              _id: new mongoose.Types.ObjectId(),
              sku: product.sku,
              label: 'Default',
              attributes: {},
              price: product.sellingPrice,
              costPrice: product.costPrice,
              stock: product.stock,
              lowStockLevel: product.minStock,
              isActive: product.status !== 'draft' && product.isActive !== false,
            }],
            stock: 0,
            minStock: 0,
            unit: ['pcs', 'set', 'kg', 'dozen'].includes(product.unit) ? product.unit : 'pcs',
            status: product.status || (product.isActive === false ? 'draft' : 'active'),
          },
        },
      );
      migrated += 1;
    }
    console.log(`Migrated ${migrated} legacy products to default variants.`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateVariants().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
