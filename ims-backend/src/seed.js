require('dotenv').config();
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Category = require('./models/Category');
const Product = require('./models/Product');
const Order = require('./models/Order');
const Payment = require('./models/Payment');
const Delivery = require('./models/Delivery');
const Feedback = require('./models/Feedback');
const StockMovement = require('./models/StockMovement');

const supplierRows = [
  ['Prakash Shrestha', 'Phewa Kitchen Suppliers', '+977 9804101001', 'Lakeside, Pokhara'],
  ['Sita Gurung', 'Gandaki Wholesale House', '+977 9804101002', 'Mahendrapul, Pokhara'],
  ['Ramesh Thapa', 'Himalayan Metal Works', '+977 9804101003', 'Chipledhunga, Pokhara'],
  ['Mina Karki', 'Seti Homeware Traders', '+977 9804101004', 'New Road, Pokhara'],
  ['Bikash Adhikari', 'Annapurna Cookware Depot', '+977 9804101005', 'Birauta, Pokhara'],
  ['Anita Poudel', 'Fewa Flame Distributors', '+977 9804101006', 'Bagar, Pokhara'],
  ['Nabin Lama', 'Western Kitchen Mart', '+977 9804101007', 'Prithvi Chowk, Pokhara'],
  ['Gita Rai', 'Machhapuchhre Goods', '+977 9804101008', 'Nadipur, Pokhara'],
];
const customerRows = [
  ['Aarav Gurung', 'aarav.gurung@example.com', '+977 9815102001', 'Lakeside, Pokhara'],
  ['Sanjita Thapa', 'sanjita.thapa@example.com', '+977 9815102002', 'Mahendrapul, Pokhara'],
  ['Bimal Karki', 'bimal.karki@example.com', '+977 9815102003', 'Birauta, Pokhara'],
  ['Rojina Adhikari', 'rojina.adhikari@example.com', '+977 9815102004', 'Nadipur, Pokhara'],
  ['Dipesh Poudel', 'dipesh.poudel@example.com', '+977 9815102005', 'Chipledhunga, Pokhara'],
  ['Nisha Shrestha', 'nisha.shrestha@example.com', '+977 9815102006', 'Bagar, Pokhara'],
  ['Kiran Lama', 'kiran.lama@example.com', '+977 9815102007', 'Prithvi Chowk, Pokhara'],
  ['Pabitra Rai', 'pabitra.rai@example.com', '+977 9815102008', 'New Road, Pokhara'],
];
const categoryRows = [
  ['Cookware', 'Pots, pans and everyday cooking essentials'],
  ['Pressure Cookers', 'Pressure cookers and compatible parts'],
  ['Gas Stoves', 'Stoves, burners and flame accessories'],
  ['Kitchen Tools', 'Utensils and food preparation tools'],
  ['Stainless Steel', 'Durable stainless-steel kitchenware'],
  ['Kitchen Sets', 'Wholesale kitchenware sets and bundles'],
];
const productRows = [
  ['Gold Deep Fry Pan 26cm', 'NKG-CK-001', 'NK Gold', 'Cookware', 920, 1290, 48, 8, 1],
  ['Gold Stainless Saucepan 2L', 'NKG-CK-002', 'NK Gold', 'Cookware', 780, 1120, 32, 6, 1],
  ['Gold Nonstick Tawa 28cm', 'NKG-CK-003', 'NK Gold', 'Cookware', 650, 950, 27, 5, 1],
  ['Gold Pressure Cooker 5L', 'NKG-PC-001', 'NK Gold', 'Pressure Cookers', 1850, 2490, 21, 4, 1],
  ['Gold Pressure Cooker 3L', 'NKG-PC-002', 'NK Gold', 'Pressure Cookers', 1420, 1990, 4, 5, 1],
  ['Gold Twin Burner Stove', 'NKG-GS-001', 'NK Gold', 'Gas Stoves', 2300, 3150, 18, 3, 1],
  ['Gold Single Burner Stove', 'NKG-GS-002', 'NK Gold', 'Gas Stoves', 1180, 1690, 16, 3, 1],
  ['Gold Steel Kettle 2L', 'NKG-SS-001', 'NK Gold', 'Stainless Steel', 720, 1050, 36, 7, 1],
  ['Gold Serving Bowl Set', 'NKG-SS-002', 'NK Gold', 'Stainless Steel', 980, 1450, 23, 5, 1],
  ['Gold Ladle and Turner Set', 'NKG-KT-001', 'NK Gold', 'Kitchen Tools', 360, 590, 44, 8, 2],
  ['Action Flame Deep Kadhai', 'AF-CK-001', 'Action Flame', 'Cookware', 860, 1240, 38, 7, 1],
  ['Action Flame Casserole 3L', 'AF-CK-002', 'Action Flame', 'Cookware', 1120, 1590, 25, 5, 1],
  ['Action Flame Flat Tawa', 'AF-CK-003', 'Action Flame', 'Cookware', 590, 890, 31, 6, 1],
  ['Action Flame Cooker 5L', 'AF-PC-001', 'Action Flame', 'Pressure Cookers', 1690, 2290, 19, 4, 1],
  ['Action Flame Cooker 3L', 'AF-PC-002', 'Action Flame', 'Pressure Cookers', 1290, 1790, 2, 4, 1],
  ['Action Flame Glass Top Stove', 'AF-GS-001', 'Action Flame', 'Gas Stoves', 2650, 3590, 12, 3, 1],
  ['Action Flame Portable Burner', 'AF-GS-002', 'Action Flame', 'Gas Stoves', 950, 1390, 15, 3, 1],
  ['Action Flame Steel Flask 1L', 'AF-SS-001', 'Action Flame', 'Stainless Steel', 550, 850, 29, 6, 1],
  ['Action Flame Kitchen Tong', 'AF-KT-001', 'Action Flame', 'Kitchen Tools', 210, 390, 52, 10, 2],
  ['Action Flame Family Cookware Set', 'AF-KS-001', 'Action Flame', 'Kitchen Sets', 4250, 5790, 9, 2, 1],
];

async function findOrCreateUser(fields, resetPassword = false) {
  let user = await User.findOne({ email: fields.email });
  if (!user) user = await User.create(fields);
  else if (resetPassword) {
    user.password = fields.password;
    await user.save();
  }
  return user;
}

async function seedAdmin(fields) {
  const isProduction = process.env.NODE_ENV === 'production';
  const admin = await findOrCreateUser(fields, isProduction);
  if (!isProduction) return admin;

  const existingAdmins = await User.find({ role: 'admin' }).select('+password');
  for (const existingAdmin of existingAdmins) {
    if (String(existingAdmin.id) !== String(admin.id) && await existingAdmin.comparePassword('Admin123!')) {
      existingAdmin.password = fields.password;
      await existingAdmin.save();
    }
  }
  return admin;
}

async function seed() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== 'true') {
    throw new Error('Production seeding is disabled; set ALLOW_SEED=true only for an intentional seed run');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.SEED_ADMIN_PASSWORD) {
    throw new Error('Set SEED_ADMIN_PASSWORD before seeding production');
  }
  if (process.env.NODE_ENV === 'production' && process.env.SEED_ADMIN_PASSWORD === 'Admin123!') {
    throw new Error('Production SEED_ADMIN_PASSWORD must not use the development default');
  }
  await connectDB();
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@example.com').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin123!';
  const demoPassword = getDemoPassword();
  if (!process.env.SEED_DEMO_PASSWORD) console.log(`Generated demo supplier/customer password: ${demoPassword}`);
  const admin = await seedAdmin({
    name: process.env.SEED_ADMIN_NAME || 'NK Gupta Stores Admin',
    email: adminEmail,
    password: adminPassword,
    role: 'admin',
    phone: '+977 9800000000',
    address: 'Pokhara, Gandaki Province, Nepal',
  });
  const suppliers = [];
  for (let index = 0; index < supplierRows.length; index += 1) {
    const [name, companyName, phone, address] = supplierRows[index];
    suppliers.push(await findOrCreateUser({
      name, email: `supplier${index + 1}@nkg.store`, password: demoPassword,
      role: 'supplier', companyName, phone, address,
    }, true));
  }
  const customers = [];
  for (const [name, email, phone, address] of customerRows) {
    customers.push(await findOrCreateUser({ name, email, password: demoPassword, role: 'customer', phone, address }, true));
  }
  const categories = new Map();
  for (const [name, description] of categoryRows) {
    const category = await Category.findOneAndUpdate(
      { name }, { $setOnInsert: { name, description, isActive: true } }, { new: true, upsert: true },
    );
    categories.set(name, category);
  }

  const products = [];
  for (let index = 0; index < productRows.length; index += 1) {
    const [name, sku, brand, categoryName, costPrice, sellingPrice, stock, minStock, minOrderQuantity] = productRows[index];
    let product = await Product.findOne({ sku });
    if (!product) {
      product = await Product.create({
        name, sku, brand, category: categories.get(categoryName).id,
        supplier: suppliers[index % suppliers.length].id,
        description: `${name}, available from NK Gupta Stores in Pokhara. Priced in NPR.`,
        costPrice, sellingPrice, stock, minStock, minOrderQuantity, isActive: true,
      });
      if (stock > 0) await StockMovement.create({
        product: product.id, type: 'purchase', quantity: stock, unitCost: product.costPrice, previousStock: 0, newStock: stock,
        reason: 'seed opening stock', note: 'Opening sample inventory', reference: 'SEED-OPENING', createdBy: admin.id,
      });
    }
    products.push(product);
  }

  for (let index = 0; index < 15; index += 1) {
    const orderNumber = `SEED-${String(index + 1).padStart(4, '0')}`;
    if (await Order.exists({ orderNumber })) continue;
    const customer = customers[index % customers.length];
    const product = products[(index * 3) % products.length];
    const quantity = Math.min(product.minOrderQuantity, Math.max(1, product.stock));
    const remaining = await Product.findOneAndUpdate(
      { _id: product.id, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { new: true },
    );
    if (!remaining) continue;
    const lineTotal = product.sellingPrice * quantity;
    const orderStatus = ['delivered', 'delivered', 'shipped', 'processing', 'pending'][index % 5];
    const paymentMethod = index % 2 === 0 ? 'cod' : 'online';
    const isPaid = orderStatus === 'delivered' && (paymentMethod === 'cod' || index % 3 !== 0);
    const createdAt = new Date(Date.now() - (index + 1) * 86400000);
    const order = await Order.create({
      orderNumber, customer: customer.id,
      items: [{ product: product.id, name: product.name, sku: product.sku, brand: product.brand, quantity, unitPrice: product.sellingPrice, lineTotal }],
      subtotal: lineTotal, discount: 0, tax: 0, total: lineTotal, status: orderStatus,
      paymentMethod, paymentStatus: isPaid ? 'paid' : 'unpaid',
      shippingAddress: customer.address, createdAt, updatedAt: createdAt,
    });
    await StockMovement.create({
      product: product.id, type: 'sale', quantity, previousStock: remaining.stock + quantity, newStock: remaining.stock,
      reason: 'seed order', note: 'Sample customer sale', reference: order.orderNumber, createdBy: admin.id, createdAt,
    });
    await Payment.create({
      order: order.id, customer: customer.id, amount: order.total, method: paymentMethod,
      status: isPaid ? 'paid' : 'pending', paidAt: isPaid ? createdAt : null, createdAt, updatedAt: createdAt,
    });
    await Delivery.create({
      order: order.id, recipientName: customer.name, phone: customer.phone, address: customer.address,
      city: 'Pokhara', status: orderStatus === 'delivered' ? 'delivered' : orderStatus === 'shipped' ? 'in_transit' : 'pending',
      deliveredAt: orderStatus === 'delivered' ? createdAt : null, createdAt, updatedAt: createdAt,
    });
    if (orderStatus === 'delivered' && index <= 5) {
      await Feedback.create({
        user: customer.id, order: order.id, product: product.id,
        rating: 4 + (index % 2), priceRating: 4, deliveryTimeRating: 5,
        comment: 'Good quality kitchenware and helpful delivery in Pokhara.',
        status: 'published', createdAt, updatedAt: createdAt,
      });
    }
  }
  console.log(`Seed ready: admin ${adminEmail}, ${suppliers.length} suppliers, ${customers.length} customers, ${categoryRows.length} categories, ${products.length} products, 15 sample orders.`);
}

function getDemoPassword(environment = process.env) {
  return environment.SEED_DEMO_PASSWORD || crypto.randomBytes(24).toString('base64url');
}

if (require.main === module) {
  seed()
    .catch((error) => {
      console.error('Seed failed:', error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}

module.exports = { seed, seedAdmin, getDemoPassword };
