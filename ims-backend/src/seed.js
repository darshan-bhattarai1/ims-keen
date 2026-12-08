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
const Campaign = require('./models/Campaign');
const MessageThread = require('./models/MessageThread');
const ReturnRequest = require('./models/ReturnRequest');
const ProductRequest = require('./models/ProductRequest');
const Settings = require('./models/Settings');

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
  ['Kitchen Sets', 'Complete cookware sets for everyday kitchens'],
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
  ['Gold Tri-ply Stockpot 8L', 'NKG-CK-004', 'NK Gold', 'Cookware', 1840, 2590, 24, 5, 1],
  ['Gold Granite Casserole 4L', 'NKG-CK-005', 'NK Gold', 'Cookware', 1460, 2090, 19, 4, 1],
  ['Gold Pressure Cooker 7L', 'NKG-PC-003', 'NK Gold', 'Pressure Cookers', 2350, 3190, 16, 4, 1],
  ['Gold Pressure Cooker Gasket Set', 'NKG-PC-004', 'NK Gold', 'Pressure Cookers', 180, 320, 42, 8, 2],
  ['Gold Brass Burner Stove', 'NKG-GS-003', 'NK Gold', 'Gas Stoves', 1780, 2490, 14, 3, 1],
  ['Gold Three Burner Stove', 'NKG-GS-004', 'NK Gold', 'Gas Stoves', 3480, 4690, 9, 2, 1],
  ['Gold Stainless Ladle Set', 'NKG-KT-002', 'NK Gold', 'Kitchen Tools', 420, 690, 36, 8, 2],
  ['Gold Silicone Spatula Set', 'NKG-KT-003', 'NK Gold', 'Kitchen Tools', 280, 490, 31, 7, 2],
  ['Gold Steel Mixing Bowl Set', 'NKG-SS-003', 'NK Gold', 'Stainless Steel', 760, 1090, 26, 5, 1],
  ['Gold Everyday Cookware Set 5pc', 'NKG-KS-001', 'NK Gold', 'Kitchen Sets', 3690, 4990, 8, 2, 1],
  ['Action Flame Nonstick Saucepan 2L', 'AF-CK-004', 'Action Flame', 'Cookware', 720, 1050, 28, 6, 1],
  ['Action Flame Pressure Cooker 8L', 'AF-PC-003', 'Action Flame', 'Pressure Cookers', 2180, 2990, 14, 3, 1],
  ['Action Flame Compact Single Stove', 'AF-GS-003', 'Action Flame', 'Gas Stoves', 790, 1190, 20, 4, 1],
  ['Action Flame Nylon Turner Set', 'AF-KT-003', 'Action Flame', 'Kitchen Tools', 240, 420, 33, 7, 2],
  ['Action Flame Steel Canister Trio', 'AF-SS-003', 'Action Flame', 'Stainless Steel', 890, 1290, 18, 4, 1],
  ['Action Flame Family Kitchen Set 7pc', 'AF-KS-002', 'Action Flame', 'Kitchen Sets', 5250, 7190, 7, 2, 1],
];

async function findOrCreateUser(fields, resetPassword = false) {
  let user = await User.findOne({ email: fields.email });
  if (!user) user = await User.create(fields);
  else if (resetPassword) {
    Object.assign(user, fields);
    await user.save();
  }
  return user;
}

async function seedAdmin(fields) {
  const isProduction = process.env.NODE_ENV === 'production';
  const admin = await findOrCreateUser(fields, isProduction);
  if (!isProduction) {
    if (admin.phone !== fields.phone) {
      admin.phone = fields.phone;
      await admin.save();
    }
    return admin;
  }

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
  const adminPhone = process.env.SEED_ADMIN_PHONE?.trim() || '';
  if (adminPhone && !/^\+[1-9]\d{7,14}$/.test(adminPhone)) {
    throw new Error('SEED_ADMIN_PHONE must be in E.164 format, such as +9779800000000');
  }
  await connectDB();
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@example.com').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin123!';
  const demoPassword = getDemoPassword();
  const admin = await seedAdmin({
    name: process.env.SEED_ADMIN_NAME || 'NK Gupta Stores Admin',
    email: adminEmail,
    password: adminPassword,
    role: 'admin',
    phone: adminPhone,
    address: 'Pokhara, Gandaki Province, Nepal',
  });
  const customers = [];
  for (const [name, email, phone, address] of customerRows) {
    const street = `${address}, Pokhara, Nepal`;
    customers.push(await findOrCreateUser({
      name,
      email,
      password: demoPassword,
      role: 'customer',
      phone,
      address: street,
      addresses: [{ label: 'Store', contactName: name, phone, street, city: 'Pokhara', province: 'Gandaki', country: 'Nepal', isDefault: true }],
    }, true));
  }
  const categories = new Map();
  const categoryImages = {
    Cookware: 'cookware',
    'Pressure Cookers': 'pressure-cookers',
    'Gas Stoves': 'gas-stoves',
    'Kitchen Tools': 'kitchen-tools',
    'Stainless Steel': 'stainless-steel',
    'Kitchen Sets': 'kitchen-sets',
  };
  for (const [name, description] of categoryRows) {
    const category = await Category.findOneAndUpdate(
      { name },
      { $set: { description, imageUrl: `/demo-images/${categoryImages[name]}.svg`, isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
    categories.set(name, category);
  }

  const products = [];
  const categorySpecs = {
    Cookware: [{ key: 'Material', value: 'Food-grade aluminum' }, { key: 'Finish', value: 'Easy-clean non-stick coating' }],
    'Pressure Cookers': [{ key: 'Material', value: 'Heavy-gauge aluminum' }, { key: 'Safety', value: 'Locking lid and pressure valve' }],
    'Gas Stoves': [{ key: 'Fuel', value: 'LPG compatible' }, { key: 'Ignition', value: 'Manual rotary control' }],
    'Kitchen Tools': [{ key: 'Material', value: 'Food-safe stainless steel and nylon' }, { key: 'Care', value: 'Hand wash recommended' }],
    'Stainless Steel': [{ key: 'Material', value: 'Food-grade stainless steel' }, { key: 'Care', value: 'Rust-resistant polished finish' }],
    'Kitchen Sets': [{ key: 'Pieces', value: 'Coordinated everyday cookware' }, { key: 'Care', value: 'Easy-clean household finish' }],
  };
  for (let index = 0; index < productRows.length; index += 1) {
    const [name, sku, brand, categoryName, costPrice, sellingPrice, stock, minStock] = productRows[index];
    const imageUrl = `/demo-images/${categoryImages[categoryName]}.svg`;
    const isFeatured = index < 6 || index % 8 === 0;
    const isNewArrival = index >= 26;
    const variantDefinition = sku === 'NKG-CK-001'
      ? [
        { suffix: '26CM', label: '26 cm', attributes: { size: '26 cm' }, factor: 0.9, stockShare: 0.4 },
        { suffix: '28CM', label: '28 cm', attributes: { size: '28 cm' }, factor: 1, stockShare: 0.35 },
        { suffix: '30CM', label: '30 cm', attributes: { size: '30 cm' }, factor: 1.12, stockShare: 0.25 },
      ]
      : sku === 'NKG-GS-001'
        ? [
          { suffix: '2B', label: '2 burners', attributes: { burners: 2 }, factor: 0.82, stockShare: 0.4 },
          { suffix: '3B', label: '3 burners', attributes: { burners: 3 }, factor: 1, stockShare: 0.35 },
          { suffix: '4B', label: '4 burners', attributes: { burners: 4 }, factor: 1.22, stockShare: 0.25 },
        ]
        : sku === 'NKG-PC-001'
          ? [
            { suffix: '3L', label: '3 L', attributes: { capacity: '3 L' }, factor: 0.82, stockShare: 0.4 },
            { suffix: '5L', label: '5 L', attributes: { capacity: '5 L' }, factor: 1, stockShare: 0.35 },
            { suffix: '7L', label: '7 L', attributes: { capacity: '7 L' }, factor: 1.2, stockShare: 0.25 },
          ]
          : null;
    let allocatedVariantStock = 0;
    const variants = variantDefinition?.map((definition, variantIndex) => {
      const variantPrice = Math.round(sellingPrice * definition.factor);
      const variantCost = Math.round(costPrice * definition.factor);
      const variantStock = variantIndex === variantDefinition.length - 1
        ? stock - allocatedVariantStock
        : Math.floor(stock * definition.stockShare);
      allocatedVariantStock += variantStock;
      return {
        sku: `${sku}-${definition.suffix}`,
        label: definition.label,
        attributes: definition.attributes,
        price: variantPrice,
        costPrice: variantCost,
        stock: variantStock,
        lowStockLevel: Math.max(1, Math.floor(minStock * definition.stockShare)),
        isActive: true,
        image: imageUrl,
      };
    }) || [];
    const data = {
      name,
      sku,
      brand,
      category: categories.get(categoryName).id,
      description: `${name} is a practical kitchen essential, available from NK Gupta Stores in Pokhara.`,
      costPrice: variantDefinition ? 0 : costPrice,
      sellingPrice: variantDefinition ? 0 : sellingPrice,
      minStock: variantDefinition ? 0 : minStock,
      unit: 'pcs',
      shortDescription: `${name} for everyday home and retail kitchen use.`,
      highlights: ['Quality checked before dispatch', 'Convenient delivery in Pokhara'],
      availabilityStatus: stock < minStock ? 'pre-order' : 'in-stock',
      status: 'active',
      imageUrl,
      images: [imageUrl],
      specs: {
        material: categorySpecs[categoryName][0].value,
        capacityLitres: categoryName === 'Pressure Cookers' ? Number(name.match(/\d+(?:\.\d+)?L/i)?.[0]?.replace(/L/i, '')) || 5 : undefined,
        dimensionsCm: categoryName === 'Cookware' ? name.match(/\d+cm/i)?.[0] || '' : '',
        thickness: 'Standard household grade',
        compatibility: { gas: true, induction: false },
        packContents: [name],
        originCountry: 'Nepal',
      },
      warrantyMonths: 12,
      careInstructions: 'Wash after use and dry before storage.',
      returnPolicyNote: 'Returns are subject to store inspection.',
      deliveryNote: 'Delivery availability is confirmed at checkout.',
      vatIncluded: false,
      variants,
      tags: [brand.toLowerCase().replaceAll(' ', '-'), categoryName.toLowerCase().replaceAll(' ', '-'), 'genuine', ...(isFeatured ? ['featured'] : []), ...(isNewArrival ? ['new-arrival'] : [])],
      isFeatured,
      isNewArrival,
      featured: isFeatured,
      originCountry: 'Nepal',
      isActive: true,
    };
    let product = await Product.findOne({ sku });
    if (product) {
      const currentVariants = new Map((product.variants || []).map((variant) => [variant.sku, variant]));
      const preservedStock = product.variants?.length
        ? product.variants.reduce((sum, variant) => sum + variant.stock, 0)
        : product.stock;
      Object.assign(product, data);
      if (variantDefinition) {
        let allocated = 0;
        product.variants = variants.map((variant, variantIndex) => {
          const current = currentVariants.get(variant.sku);
          const variantStock = current?.stock ?? (variantIndex === variants.length - 1
            ? preservedStock - allocated
            : Math.floor(preservedStock * variantDefinition[variantIndex].stockShare));
          allocated += variantStock;
          return { ...variant, _id: current?.id, stock: variantStock };
        });
        product.stock = 0;
      } else product.variants = [];
      await product.save();
    } else {
      product = await Product.create({ ...data, stock: variantDefinition ? 0 : stock });
      if (variantDefinition) {
        const openingRows = product.variants.filter((variant) => variant.stock > 0).map((variant) => ({
          product: product.id, variantId: variant.id, variantSku: variant.sku, variantLabel: variant.label,
          type: 'purchase', quantity: variant.stock, unitCost: variant.costPrice, previousStock: 0, newStock: variant.stock,
          reason: 'seed opening stock', note: 'Demo opening variant inventory', reference: `SEED-OPENING-${variant.sku}`, createdBy: admin.id,
        }));
        if (openingRows.length) await StockMovement.insertMany(openingRows);
      } else if (stock > 0) await StockMovement.create({
        product: product.id, type: 'purchase', quantity: stock, unitCost: product.costPrice, previousStock: 0, newStock: stock,
        reason: 'seed opening stock', note: 'Demo opening inventory', reference: `SEED-OPENING-${sku}`, createdBy: admin.id,
      });
    }
    products.push(product);
  }

  const now = new Date();
  const day = 86400000;
  const campaignRows = [
    { title: 'Pokhara Kitchen Week', startsAt: new Date(now.getTime() - day), endsAt: new Date(now.getTime() + 14 * day), percentDiscount: 8, products: products.slice(0, 8) },
    { title: 'New Season Stock-up', startsAt: new Date(now.getTime() + 7 * day), endsAt: new Date(now.getTime() + 21 * day), percentDiscount: 12, products: products.slice(8, 16) },
    { title: 'Last Month Kitchen Deals', startsAt: new Date(now.getTime() - 60 * day), endsAt: new Date(now.getTime() - 30 * day), percentDiscount: 15, products: products.slice(16, 24) },
  ];
  for (const campaign of campaignRows) {
    await Campaign.findOneAndUpdate(
      { title: campaign.title },
      { $set: { ...campaign, bannerImage: '/demo-images/kitchen-sets.svg', isActive: true } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
  }
  const storeSettings = await Settings.findOne({ key: 'store' }).select('advertisedProducts advertisedProduct').lean();
  let advertisedProducts = storeSettings?.advertisedProducts?.length
    ? storeSettings.advertisedProducts.map(String)
    : storeSettings?.advertisedProduct ? [String(storeSettings.advertisedProduct)] : [];
  const defaultAdvertisedSkus = ['NKG-CK-001', 'NKG-GS-001', 'AF-CK-001', 'AF-GS-001'];
  const defaultAdvertisedProducts = defaultAdvertisedSkus
    .map((sku) => products.find((product) => product.sku === sku))
    .filter(Boolean)
    .map((product) => String(product._id));
  const previousDefaultAdvertisement = String(products.find((product) => product.isFeatured)?._id || products[0]._id);
  if (!advertisedProducts.length || (advertisedProducts.length === 1 && advertisedProducts[0] === previousDefaultAdvertisement)) {
    advertisedProducts = defaultAdvertisedProducts;
  }
  await Settings.findOneAndUpdate(
    { key: 'store' },
    { $setOnInsert: { key: 'store', currencyRates: { NPR: 1, INR: 0.625, USD: 0.0071 } }, $set: { brands: 'NK Gold, Action Flame', advertisedProducts, advertisedProduct: advertisedProducts[0] || null } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  const statuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
  const demoOrders = [];
  for (let index = 0; index < 15; index += 1) {
    const orderNumber = `SEED-${String(index + 1).padStart(4, '0')}`;
    const customer = customers[index % customers.length];
    const availableProducts = products.filter((item) => !item.variants?.length);
    let product = availableProducts[(index * 3) % availableProducts.length];
    const quantity = 1 + (index % 2);
    let order = await Order.findOne({ orderNumber });
    let remaining;
    if (!order) {
      remaining = await Product.findOneAndUpdate(
        { _id: product.id, stock: { $gte: quantity } },
        { $inc: { stock: -quantity } },
        { new: true },
      );
      if (!remaining) {
        const alternative = await Product.findOneAndUpdate(
          { isActive: true, stock: { $gte: quantity }, _id: { $ne: product.id } },
          { $inc: { stock: -quantity } },
          { new: true, sort: { stock: -1 } },
        );
        if (!alternative) throw new Error(`Not enough stock to seed ${orderNumber}`);
        product = alternative;
        remaining = alternative;
      }
    }
    const lineTotal = product.sellingPrice * quantity;
    const orderStatus = statuses[index % statuses.length];
    const paymentMethod = index % 2 === 0 ? 'cod' : 'online';
    const isPaid = orderStatus === 'delivered' || (orderStatus === 'confirmed' && paymentMethod === 'online');
    const createdAt = new Date(now.getTime() - (index + 1) * 2 * day);
    const timelineStatuses = ['pending', ...(orderStatus === 'pending' ? [] : ['confirmed']), ...(['processing', 'shipped', 'delivered'].includes(orderStatus) ? ['processing'] : []), ...(['shipped', 'delivered'].includes(orderStatus) ? ['shipped'] : []), ...(orderStatus === 'delivered' ? ['delivered'] : []), ...(orderStatus === 'cancelled' ? ['cancelled'] : [])];
    const orderFields = {
      customer: customer.id,
      items: [{ product: product.id, name: product.name, sku: product.sku, brand: product.brand, quantity, stockDeducted: quantity, preOrderQuantity: 0, unitPrice: product.sellingPrice, lineTotal }],
      subtotal: lineTotal,
      discount: 0,
      tax: 0,
      total: lineTotal,
      status: orderStatus,
      paymentStatus: isPaid ? 'paid' : 'unpaid',
      paidAmount: isPaid ? lineTotal : 0,
      paymentMethod,
      shippingAddress: customer.address,
      notes: 'Demo order for the NK Gupta Stores walkthrough.',
      timeline: timelineStatuses.map((status, position) => ({ status, createdAt: new Date(createdAt.getTime() + position * 60000) })),
      createdAt,
      updatedAt: createdAt,
    };
    try {
      if (order) {
        order.set(orderFields);
        await order.save();
      } else {
        order = await Order.create({ orderNumber, ...orderFields });
        await StockMovement.findOneAndUpdate(
          { reference: orderNumber, product: product.id, reason: 'seed order' },
          { $set: { type: 'sale', quantity, previousStock: remaining.stock + quantity, newStock: remaining.stock, note: 'Demo sample order', createdBy: admin.id } },
          { new: true, upsert: true, setDefaultsOnInsert: true },
        );
      }
      await Payment.findOneAndUpdate(
        { order: order.id },
        { $set: { customer: customer.id, amount: lineTotal, method: paymentMethod, status: isPaid ? 'paid' : 'pending', paidAt: isPaid ? createdAt : null, kind: 'payment', transactionId: '' }, $setOnInsert: { order: order.id } },
        { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
      );
      const deliveryStatus = ({ pending: 'pending', confirmed: 'packed', processing: 'packed', shipped: 'in_transit', delivered: 'delivered', cancelled: 'failed' })[orderStatus];
      await Delivery.findOneAndUpdate(
        { order: order.id },
        { $set: { recipientName: customer.name, phone: customer.phone, address: customer.address, city: 'Pokhara', status: deliveryStatus, deliveredAt: orderStatus === 'delivered' ? createdAt : null }, $setOnInsert: { order: order.id } },
        { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
      );
      demoOrders.push({ order, customer, product, quantity, index, createdAt });
    } catch (error) {
      if (!await Order.exists({ orderNumber })) await Product.updateOne({ _id: product.id }, { $inc: { stock: quantity } });
      throw error;
    }
  }

  for (const demo of demoOrders) {
    if (demo.order.status === 'delivered' && demo.index % 2 === 0) {
      await Feedback.findOneAndUpdate(
        { order: demo.order.id },
        { $set: { user: demo.customer.id, product: demo.product.id, rating: 5, priceRating: 4, deliveryTimeRating: 5, comment: 'Good quality kitchenware and helpful delivery in Pokhara.', status: 'published' }, $setOnInsert: { order: demo.order.id } },
        { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
      );
    }
  }

  for (const index of [0, 2, 4]) {
    const customer = customers[index];
    const messageDate = new Date(now.getTime() - (index + 1) * day);
    await MessageThread.findOneAndUpdate(
      { customer: customer.id },
      { $set: { messages: [
        { author: customer.id, role: 'customer', body: 'Could you confirm availability for my next Pokhara delivery?', createdAt: messageDate },
        { author: admin.id, role: 'admin', body: 'Thanks for asking. The current stock and delivery estimate are available in your account.', createdAt: new Date(messageDate.getTime() + 3600000) },
      ] }, $setOnInsert: { customer: customer.id } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
    await ProductRequest.findOneAndUpdate(
      { customer: customer.id, name: 'Large stainless stockpot' },
      { $set: { description: 'Commercial kitchen size with a fitted lid', quantity: 12, targetPrice: 2800, status: 'reviewing', adminNote: 'Demo product request under review.' }, $setOnInsert: { customer: customer.id, name: 'Large stainless stockpot' } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
  }

  const returnDemo = demoOrders.find(({ order }) => order.status === 'delivered');
  if (returnDemo) {
    await ReturnRequest.findOneAndUpdate(
      { customer: returnDemo.customer.id, order: returnDemo.order.id, product: returnDemo.product.id },
      { $set: { productName: returnDemo.product.name, quantity: 1, reason: 'One item arrived with a dented outer box.', status: 'pending', refundAmount: 0, adminNote: '' }, $setOnInsert: { customer: returnDemo.customer.id, order: returnDemo.order.id, product: returnDemo.product.id } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true },
    );
  }

  console.log('Admin login: /admin/login');
  console.log(`Seed ready: admin ${adminEmail}, ${customers.length} Pokhara customers, ${categoryRows.length} categories, ${products.length} products, ${campaignRows.length} campaigns and 15 sample orders.`);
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
