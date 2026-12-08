require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Product = require('./models/Product');

async function migrateB2c() {
  await connectDB();
  try {
    const result = await User.updateMany(
      {},
      { $unset: { businessName: '', companyName: '', panVatNumber: '' } },
    );
    const productResult = await Product.updateMany({}, { $unset: { minOrderQuantity: '', priceTiers: '' } });
    const variantResult = await Product.updateMany(
      { variants: { $exists: true } },
      { $unset: { 'variants.$[].priceTiers': '' } },
    );
    console.log(`Removed legacy profile fields from ${result.modifiedCount} users and pricing fields from ${productResult.modifiedCount + variantResult.modifiedCount} products.`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateB2c().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
