require('dotenv').config();
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const jwt = require('jsonwebtoken');
const { getDemoPassword, seedAdmin } = require('../src/seed');
const User = require('../src/models/User');
const { escapeCsvCell } = require('../src/controllers/reportsController');
const { errorHandler } = require('../src/middleware/errors');

const api = process.env.API_URL || 'http://127.0.0.1:5000/api';
const backendRoot = path.resolve(__dirname, '..');
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/nk-gupta-ims';
const testJwtSecret = process.env.JWT_SECRET || 'local-development-only-secret-do-not-use-in-production';

async function request(pathname, { token, method = 'GET', body, form, headers = {}, base = api } = {}) {
  const requestHeaders = {
    ...headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
  };
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: requestHeaders,
    ...(form !== undefined ? { body: form } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = text; }
  return { response, data };
}

async function expectOk(pathname, options) {
  const result = await request(pathname, options);
  assert.ok(result.response.ok, `${options?.method || 'GET'} ${pathname} failed (${result.response.status}): ${JSON.stringify(result.data)}`);
  return result.data;
}

async function expectStatus(pathname, status, options) {
  const result = await request(pathname, options);
  assert.equal(result.response.status, status, `${options?.method || 'GET'} ${pathname} expected ${status}, received ${result.response.status}: ${JSON.stringify(result.data)}`);
  return result;
}

async function login(email, password, role, base = api) {
  const result = await expectOk('/auth/login', { method: 'POST', body: { email, password, role }, base });
  assert.ok(result.token, 'Login must return a JWT');
  assert.equal(Object.hasOwn(result.data, 'password'), false, 'Passwords must never be returned');
  return { token: result.token, user: result.data };
}

function runNode(args, env = {}) {
  return spawnSync(process.execPath, args, {
    cwd: backendRoot,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 10000,
  });
}

function testStartupAndConfig() {
  for (const secret of ['short', 'replace-with-a-long-random-secret']) {
    const result = runNode(['src/server.js'], { MONGODB_URI: mongoUri, JWT_SECRET: secret });
    assert.equal(result.status, 1, 'API startup must reject short and placeholder JWT secrets');
    assert.match(`${result.stdout}${result.stderr}`, /JWT_SECRET must be at least 32 characters/);
  }
  const refusedSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'false',
    MONGODB_URI: mongoUri,
  });
  assert.equal(refusedSeed.status, 1, 'Production seed must be refused unless explicitly allowed');
  assert.match(`${refusedSeed.stdout}${refusedSeed.stderr}`, /Production seeding is disabled/);
  const incompleteProductionSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'true',
    SEED_ADMIN_PASSWORD: '',
    MONGODB_URI: mongoUri,
  });
  assert.equal(incompleteProductionSeed.status, 1);
  assert.match(`${incompleteProductionSeed.stdout}${incompleteProductionSeed.stderr}`, /Set SEED_ADMIN_PASSWORD/);
  const defaultPasswordProductionSeed = runNode(['src/seed.js'], {
    NODE_ENV: 'production',
    ALLOW_SEED: 'true',
    SEED_ADMIN_PASSWORD: 'Admin123!',
    MONGODB_URI: mongoUri,
  });
  assert.equal(defaultPasswordProductionSeed.status, 1, 'Production seed must reject the public development admin password');
  assert.match(`${defaultPasswordProductionSeed.stdout}${defaultPasswordProductionSeed.stderr}`, /must not use the development default/);

  const wildcardCors = runNode(['-e', "require('./src/app')"], {
    NODE_ENV: 'test',
    CLIENT_ORIGIN: '*',
  });
  assert.equal(wildcardCors.status, 1, 'Credentialed CORS must reject a wildcard origin');
  assert.match(`${wildcardCors.stdout}${wildcardCors.stderr}`, /CLIENT_ORIGIN cannot be \*/);
  const proxyConfig = runNode(['-e', "process.stdout.write(String(require('./src/app').get('trust proxy')))"], {
    NODE_ENV: 'test',
    CLIENT_ORIGIN: 'http://localhost:5173',
    TRUST_PROXY: 'loopback',
  });
  assert.equal(proxyConfig.status, 0);
  assert.equal(proxyConfig.stdout, 'loopback', 'TRUST_PROXY must configure Express trust proxy');
}

async function testProductionAdminPasswordRotation() {
  const originalFindOne = User.findOne;
  const originalFind = User.find;
  const originalEnvironment = process.env.NODE_ENV;
  const existingAdmin = {
    id: 'production-admin',
    password: 'old-development-password-hash',
    saved: false,
    async comparePassword() { return false; },
    async save() { this.saved = true; },
  };
  const legacyAdmin = {
    id: 'legacy-admin',
    email: 'admin@example.com',
    password: 'legacy-development-password-hash',
    saved: false,
    async comparePassword(password) { return password === 'Admin123!'; },
    async save() { this.saved = true; },
  };
  User.findOne = async () => existingAdmin;
  User.find = () => ({ select: async () => [existingAdmin, legacyAdmin] });
  try {
    process.env.NODE_ENV = 'production';
    const updatedAdmin = await seedAdmin({
      name: 'Existing Admin',
      email: 'production-admin@example.com',
      password: 'ProductionAdminE2ETest123!',
    });
    assert.equal(updatedAdmin.password, 'ProductionAdminE2ETest123!');
    assert.equal(updatedAdmin.saved, true, 'Production seeding must save the configured password for an existing admin');
    assert.equal(legacyAdmin.password, 'ProductionAdminE2ETest123!');
    assert.equal(legacyAdmin.saved, true, 'Production seeding must rotate other admins using the public development password');
  } finally {
    User.findOne = originalFindOne;
    User.find = originalFind;
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
  }
}

function testProductionErrorPolicy() {
  const oldEnvironment = process.env.NODE_ENV;
  const oldLogger = console.error;
  let logged = false;
  try {
    process.env.NODE_ENV = 'production';
    console.error = () => { logged = true; };
    const response = {
      status(code) { this.statusCode = code; return this; },
      json(value) { this.body = value; return this; },
    };
    errorHandler(new Error('private database details'), {}, response, () => {});
    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.body, { message: 'Internal server error' });
    assert.equal(logged, true, 'Production 500 details must be logged server-side');
  } finally {
    console.error = oldLogger;
    if (oldEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnvironment;
  }
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startTestServer(nodeEnv = 'production', allowMockPayments = '') {
  const port = await freePort();
  const env = {
    ...process.env,
    MONGODB_URI: mongoUri,
    JWT_SECRET: testJwtSecret,
    PORT: String(port),
    NODE_ENV: nodeEnv,
    CLIENT_ORIGIN: 'http://localhost:5173',
    API_RATE_LIMIT: '20',
    API_WRITE_RATE_LIMIT: '5',
    ALLOW_MOCK_PAYMENTS: allowMockPayments,
  };
  let output = '';
  const child = spawn(process.execPath, ['src/server.js'], { cwd: backendRoot, env });
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  const base = `http://127.0.0.1:${port}/api`;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Test API exited early: ${output}`);
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return { child, base, logs: () => output };
    } catch (error) {
      if (attempt === 49) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`Test API did not start: ${output}`);
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  child.kill('SIGTERM');
  await Promise.race([
    once(child, 'exit'),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (child.exitCode === null) child.kill('SIGKILL');
}

async function run() {
  testStartupAndConfig();
  await testProductionAdminPasswordRotation();
  testProductionErrorPolicy();
  assert.notEqual(getDemoPassword({}), getDemoPassword({}), 'Seed-generated demo passwords must be random');
  assert.equal(getDemoPassword({ SEED_DEMO_PASSWORD: 'ConfiguredDemo123!' }), 'ConfiguredDemo123!');
  assert.ok(escapeCsvCell('\t=1+1').startsWith('"\'\t'), 'CSV export must neutralize a leading tab');
  assert.ok(escapeCsvCell('\r=1+1').startsWith('"\'\r'), 'CSV export must neutralize a leading carriage return');

  await expectOk('/health');
  await expectStatus('/orders', 401);
  await expectStatus('/inventory', 401);
  const admin = await login(process.env.SEED_ADMIN_EMAIL || 'admin@example.com', process.env.SEED_ADMIN_PASSWORD || 'Admin123!', 'admin');
  const originalSettings = (await expectOk('/settings', { token: admin.token })).data;
  const testedCompany = `${originalSettings.companyName || 'NK Gupta Stores'} E2E`;
  const testedHours = `${originalSettings.businessHours || 'Sunday-Friday, 09:00-18:00'} E2E`;
  const testedNotifications = { ...(originalSettings.notifications || {}), lowStock: !(originalSettings.notifications?.lowStock ?? true) };
  await expectOk('/settings', { token: admin.token, method: 'PUT', body: { companyName: testedCompany, businessHours: testedHours, notifications: testedNotifications } });
  const savedSettings = (await expectOk('/settings', { token: admin.token })).data;
  assert.equal(savedSettings.companyName, testedCompany);
  assert.equal(savedSettings.businessHours, testedHours);
  assert.equal(savedSettings.notifications.lowStock, testedNotifications.lowStock);
  await expectOk('/settings', {
    token: admin.token,
    method: 'PUT',
    body: {
      companyName: originalSettings.companyName || 'NK Gupta Stores',
      businessHours: originalSettings.businessHours || 'Sunday-Friday, 09:00-18:00',
      notifications: originalSettings.notifications || { lowStock: true, newOrders: true, payments: true },
    },
  });

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-${suffix}@example.com`;
  const customerPassword = 'CustomerE2E123!';
  const registered = await expectOk('/auth/register', {
    method: 'POST',
    body: {
      name: 'Sita Gurung',
      email,
      password: customerPassword,
      phone: '+977 9800000011',
      address: 'Lakeside, Pokhara, Nepal',
      role: 'customer',
    },
  });
  assert.equal(Object.hasOwn(registered.data, 'password'), false);
  const customer = await login(email, customerPassword, 'customer');
  const expiredToken = jwt.sign({ sub: customer.user._id }, testJwtSecret, { algorithm: 'HS256', expiresIn: -1 });
  await expectStatus('/auth/me', 401, { token: expiredToken });
  await expectStatus('/auth/login', 400, {
    method: 'POST',
    body: { email: { $ne: null }, password: customerPassword },
  });
  await expectStatus('/auth/register', 400, {
    method: 'POST',
    body: { name: 'Role Escalation Attempt', email: `role-escalation-${suffix}@example.com`, password: customerPassword, role: 'admin' },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: { $ne: null }, quantity: 1 }], paymentMethod: 'cod' },
  });
  await expectOk('/auth/me', {
    token: customer.token,
    method: 'PATCH',
    body: { role: 'admin', isActive: false, passwordChangedAt: '2099-01-01' },
  });
  const protectedProfile = await expectOk('/auth/me', { token: customer.token });
  assert.equal(protectedProfile.data.role, 'customer', 'Profile updates must not permit role assignment');
  assert.equal(protectedProfile.data.isActive, true, 'Profile updates must not deactivate an account');
  const duplicateRegistration = await request('/auth/register', {
    method: 'POST',
    body: { name: 'Duplicate User', email, password: customerPassword, role: 'customer' },
  });
  assert.equal(duplicateRegistration.response.status, 409, 'Duplicate registration must remain a conflict');
  const unknownLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: `missing-${suffix}@example.com`, password: customerPassword },
  });
  const wrongPasswordLogin = await request('/auth/login', {
    method: 'POST',
    body: { email, password: 'DefinitelyWrong123!' },
  });
  assert.equal(unknownLogin.response.status, 401);
  assert.equal(unknownLogin.data.message, wrongPasswordLogin.data.message, 'Login failures must use a generic message');
  const alteredHeader = Buffer.from(JSON.stringify({ alg: 'HS384', typ: 'JWT' })).toString('base64url');
  const wrongAlgorithmToken = `${alteredHeader}.${customer.token.split('.')[1]}.${customer.token.split('.')[2]}`;
  assert.equal((await request('/auth/me', { token: wrongAlgorithmToken })).response.status, 401, 'JWT verification must reject non-HS256 algorithms');
  assert.equal(JSON.parse(Buffer.from(customer.token.split('.')[0], 'base64url')).alg, 'HS256');

  const supplierRegistration = await expectOk('/auth/register', {
    method: 'POST',
    body: {
      name: 'E2E Supplier',
      email: `supplier-${suffix}@example.com`,
      password: 'SupplierE2E123!',
      role: 'supplier',
      companyName: 'Pokhara E2E Kitchen Supply',
      phone: '+977 9800000022',
      address: 'Chipledhunga, Pokhara',
    },
  });
  const supplier = await login(supplierRegistration.data.email, 'SupplierE2E123!', 'supplier');

  const supplierList = await expectOk('/suppliers?limit=100', { token: admin.token });
  const catalogue = await expectOk('/products?limit=100', { token: admin.token });
  const product = catalogue.data.find((item) => item.isActive && item.supplier);
  assert.ok(product, 'Seed must include an active product with a supplier');
  const originalProductSupplierId = String(product.supplier?._id || product.supplier);
  const otherSupplier = supplierList.data.find((item) => String(item._id) === originalProductSupplierId);
  assert.ok(otherSupplier, 'The selected product supplier must be present in supplier management');
  const otherBrandProduct = catalogue.data.find((item) => item.isActive
    && item.brand !== product.brand && String(item.supplier?._id || item.supplier) !== originalProductSupplierId);
  assert.ok(otherBrandProduct, 'Seed must include another brand assigned to a different supplier');
  const startingStocks = [
    { productId: product._id, quantity: product.stock },
    { productId: otherBrandProduct._id, quantity: otherBrandProduct.stock },
  ];
  for (const stock of startingStocks) {
    if (stock.quantity < 100) {
      await expectOk('/inventory/update-stock', {
        token: admin.token,
        method: 'POST',
        body: { productId: stock.productId, type: 'set', quantity: 100, reason: 'adjustment', notes: 'E2E test stock setup' },
      });
    }
  }
  await expectOk(`/products/${product._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { supplier: supplier.user._id },
  });

  const customerProducts = await expectOk('/products?limit=100', { token: customer.token });
  assert.ok(customerProducts.data.length);
  assert.equal(Object.hasOwn(customerProducts.data[0], 'costPrice'), false, 'Customer product lists must hide cost price');
  assert.equal(Object.hasOwn(customerProducts.data[0], 'supplier'), false, 'Customer product lists must hide supplier');
  const customerProduct = (await expectOk(`/products/${product._id}`, { token: customer.token })).data;
  assert.equal(Object.hasOwn(customerProduct, 'costPrice'), false);
  assert.equal(Object.hasOwn(customerProduct, 'supplier'), false);
  const supplierProducts = await expectOk(`/products?supplier=${otherSupplier._id}&limit=100`, { token: supplier.token });
  assert.ok(supplierProducts.data.some((item) => item._id === product._id), 'Supplier query filters must not override own-product scoping');
  assert.ok(supplierProducts.data.every((item) => String(item.supplier?._id || item.supplier) === supplier.user._id));
  assert.equal(Object.hasOwn(supplierProducts.data[0], 'costPrice'), false, 'Supplier product lists must hide cost price');
  const supplierProduct = (await expectOk(`/products/${product._id}`, { token: supplier.token })).data;
  assert.equal(Object.hasOwn(supplierProduct, 'costPrice'), false, 'Supplier product details must hide cost price');

  await expectStatus(`/products?brand=unknown`, 400, { token: admin.token });
  await expectStatus('/products?stockStatus=unknown', 400, { token: admin.token });
  await expectStatus('/inventory?stockStatus=unknown', 400, { token: admin.token });
  await expectStatus('/orders?status=unknown', 400, { token: customer.token });
  await expectStatus('/orders?status%5B%24ne%5D=x', 400, { token: customer.token });
  await expectStatus('/products?brand%5B%24gt%5D=', 400, { token: admin.token });
  await expectStatus('/products?%24where=true', 400, { token: admin.token });
  await expectStatus('/products?field.name=x', 400, { token: admin.token });
  await expectStatus('/reports/sales?brand=unknown', 400, { token: admin.token });

  const invalidCategoryImage = await request('/categories', {
    token: admin.token,
    method: 'POST',
    body: { name: `Invalid Image ${suffix}`, imageUrl: 'javascript:alert(1)' },
  });
  assert.equal(invalidCategoryImage.response.status, 400, 'Category image URLs must be constrained to uploads or HTTPS');
  await expectStatus(`/products/${product._id}`, 400, {
    token: admin.token,
    method: 'PATCH',
    body: { imageUrl: 'data:text/html,unsafe' },
  });

  const quantity = product.minOrderQuantity;
  const otherQuantity = otherBrandProduct.minOrderQuantity;
  const productBefore = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity: 1001 }], paymentMethod: 'cod' },
  });
  await expectStatus('/orders', 400, {
    token: customer.token,
    method: 'POST',
    body: { items: Array.from({ length: 51 }, () => ({ product: product._id, quantity: 1 })), paymentMethod: 'cod' },
  });
  const rejectedAdminDiscount = await request('/orders', {
    token: admin.token,
    method: 'POST',
    body: {
      customer: customer.user._id,
      items: [{ product: product._id, quantity }],
      discount: product.sellingPrice * quantity + 1,
      paymentMethod: 'cod',
    },
  });
  assert.equal(rejectedAdminDiscount.response.status, 400, 'Admin discounts must not exceed the subtotal');

  const fullyDiscountedOrder = (await expectOk('/orders', {
    token: admin.token,
    method: 'POST',
    body: {
      customer: customer.user._id,
      items: [{ product: product._id, quantity }],
      discount: product.sellingPrice * quantity,
      tax: product.sellingPrice,
      paymentMethod: 'cod',
    },
  })).data;
  assert.equal(fullyDiscountedOrder.discount, fullyDiscountedOrder.subtotal);
  assert.equal(fullyDiscountedOrder.total, 0, 'An admin discount equal to subtotal must be accepted');
  assert.equal(fullyDiscountedOrder.tax, 0);
  await expectOk(`/orders/${fullyDiscountedOrder._id}/status`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'cancelled' },
  });

  const subtotal = product.sellingPrice * quantity + otherBrandProduct.sellingPrice * otherQuantity;
  const orderResult = await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: {
      items: [{ product: product._id, quantity }, { product: otherBrandProduct._id, quantity: otherQuantity }],
      paymentMethod: 'cod',
      shippingAddress: 'Lakeside, Pokhara, Nepal',
      discount: subtotal,
      tax: subtotal,
      notes: 'Contact +977-9812345678 at Lakeside, Pokhara',
    },
  });
  const order = orderResult.data;
  assert.equal(order.discount, 0, 'Customer-supplied discounts must be ignored');
  assert.equal(order.tax, 0, 'Tax must be calculated server-side, not supplied by the customer');
  assert.equal(order.total, subtotal, 'Customers must pay the undiscounted product total');
  const productAfterOrder = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  assert.equal(productAfterOrder, productBefore - quantity, 'Order must deduct stock');

  const supplierOrders = await expectOk('/orders?limit=100', { token: supplier.token });
  const supplierOrder = supplierOrders.data.find((item) => item._id === order._id);
  assert.ok(supplierOrder, 'Supplier must see an order that includes their product');
  assert.equal(supplierOrder.items.length, 1, 'Supplier order views must contain only that supplier’s products');
  assert.equal(supplierOrder.items[0].product.supplier, supplier.user._id);
  assert.equal(supplierOrder.ownSubtotal, product.sellingPrice * quantity);
  assert.equal(supplierOrder.subtotal, supplierOrder.ownSubtotal);
  assert.equal(Object.hasOwn(supplierOrder.customer, 'email'), false);
  assert.equal(Object.hasOwn(supplierOrder.customer, 'phone'), false);
  assert.equal(Object.hasOwn(supplierOrder.customer, 'address'), false);
  assert.equal(supplierOrder.customer.city, 'Pokhara');
  assert.equal(Object.hasOwn(supplierOrder, 'notes'), false, 'Supplier list views must not expose customer order notes');
  for (const search of [customer.user.name, customer.user.email]) {
    const searchResult = await expectOk(`/orders?search=${encodeURIComponent(search)}`, { token: supplier.token });
    assert.equal(searchResult.pagination.total, 0, 'Supplier order search must not reveal customer identity');
  }
  const supplierOrderNumberSearch = await expectOk(`/orders?search=${encodeURIComponent(order.orderNumber)}`, { token: supplier.token });
  assert.ok(supplierOrderNumberSearch.data.some((item) => item._id === order._id), 'Suppliers must still be able to search by order number');
  const supplierOrderDetail = (await expectOk(`/orders/${order._id}`, { token: supplier.token })).data;
  assert.equal(supplierOrderDetail.items.length, 1);
  assert.equal(Object.hasOwn(supplierOrderDetail.customer, 'email'), false);
  assert.equal(Object.hasOwn(supplierOrderDetail.customer, 'phone'), false);
  assert.equal(Object.hasOwn(supplierOrderDetail.customer, 'address'), false);
  assert.equal(Object.hasOwn(supplierOrderDetail.delivery, 'phone'), false);
  assert.equal(Object.hasOwn(supplierOrderDetail.delivery, 'address'), false);
  assert.equal(supplierOrderDetail.delivery.city, 'Pokhara');
  assert.equal(Object.hasOwn(supplierOrderDetail, 'notes'), false, 'Supplier detail views must not expose customer order notes');
  assert.equal(Object.hasOwn(supplierOrderDetail.payment, 'amount'), false, 'Supplier details must not leak the entire order payment amount');

  await expectStatus('/payments', 403, {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, amount: 1, method: 'cash' },
  });
  await expectStatus('/payments', 403, { token: supplier.token });

  for (const status of ['processing', 'shipped', 'delivered']) {
    await expectOk(`/orders/${order._id}/status`, { token: admin.token, method: 'PATCH', body: { status } });
  }
  const deliveredOrder = (await expectOk(`/orders/${order._id}`, { token: customer.token })).data;
  assert.equal(deliveredOrder.status, 'delivered');
  assert.equal(deliveredOrder.paymentStatus, 'paid', 'COD must be paid on delivery');
  const invoice = await request(`/orders/${order._id}/invoice`, { token: customer.token });
  assert.ok(invoice.response.ok, 'Delivered orders must have a printable invoice');
  assert.match(invoice.response.headers.get('content-type') || '', /text\/html/);
  assert.match(invoice.data, new RegExp(order.orderNumber));
  const feedbackResult = await expectOk('/feedback', {
    token: customer.token,
    method: 'POST',
    body: { order: order._id, rating: 5, priceRating: 4, deliveryTimeRating: 5, comment: 'E2E delivery feedback' },
  });
  const feedback = feedbackResult.data;
  const editedFeedback = (await expectOk(`/feedback/${feedback._id}`, {
    token: customer.token,
    method: 'PATCH',
    body: { rating: 4, comment: 'Updated while pending' },
  })).data;
  assert.equal(editedFeedback.status, 'pending', 'Editing pending feedback must keep/reset its status to pending');
  await expectOk(`/feedback/${feedback._id}`, { token: admin.token, method: 'PATCH', body: { status: 'published' } });
  await expectStatus(`/feedback/${feedback._id}`, 409, {
    token: customer.token,
    method: 'PATCH',
    body: { comment: 'Published feedback is immutable for customers' },
  });

  const reportDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' });
  const day = reportDay.format(new Date(order.createdAt));
  const extraSalesOrder = await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  });
  const adminPaymentOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod' },
  })).data;
  const recordedPayment = await expectOk('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: adminPaymentOrder._id, amount: adminPaymentOrder.total, method: 'cash' },
  });
  assert.equal(recordedPayment.orderPaymentStatus, 'paid', 'Administrators must be able to record valid payments');
  const replayOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod' },
  })).data;
  const replayTransactionId = `manual-replay-${suffix}`;
  const replayAmount = Math.floor(replayOrder.total / 2);
  const replayAttempts = await Promise.all([0, 1].map(() => request('/payments', {
    token: admin.token,
    method: 'POST',
    body: { order: replayOrder._id, amount: replayAmount, method: 'cash', transactionId: replayTransactionId },
  })));
  assert.deepEqual(replayAttempts.map((attempt) => attempt.response.status).sort(), [201, 409]);
  const replayPayments = await expectOk(`/payments?order=${replayOrder._id}`, { token: admin.token });
  assert.equal(replayPayments.data.filter((payment) => payment.transactionId === replayTransactionId).length, 1);
  const replayedOrder = (await expectOk(`/orders/${replayOrder._id}`, { token: admin.token })).data;
  assert.equal(replayedOrder.paidAmount, replayAmount, 'A duplicate transaction must not increase paidAmount');
  assert.equal(replayedOrder.paymentStatus, 'partial', 'A duplicate partial transaction must not settle an order');
  const sales = (await expectOk(`/reports/sales?from=${day}&to=${day}`, { token: admin.token })).data;
  assert.ok(sales.orderCount >= 1 && sales.revenue >= order.total, 'Sales report must include the test order');
  const brandedSales = (await expectOk(`/reports/sales?from=${day}&to=${day}&brand=${encodeURIComponent(product.brand)}`, { token: admin.token })).data;
  const firstOrdersPage = await expectOk('/orders?limit=100&page=1', { token: admin.token });
  const allOrders = [...firstOrdersPage.data];
  for (let page = 2; page <= firstOrdersPage.pagination.pages; page += 1) {
    const ordersPage = await expectOk(`/orders?limit=100&page=${page}`, { token: admin.token });
    allOrders.push(...ordersPage.data);
  }
  const expectedBrandOrders = allOrders.filter((item) => item.status !== 'cancelled'
    && item.items.some((line) => line.brand === product.brand)
    && reportDay.format(new Date(item.createdAt)) === day).length;
  assert.equal(brandedSales.orderCount, expectedBrandOrders);

  const onlineOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const firstConfirmation = await request(`/payments/${onlineOrder._id}`, { token: customer.token, method: 'POST', body: {} });
  assert.equal(firstConfirmation.response.status, 201, 'Mock online payment should be enabled in development');
  const duplicateConfirmation = await request(`/payments/${onlineOrder._id}`, { token: customer.token, method: 'POST', body: {} });
  assert.equal(duplicateConfirmation.response.status, 200);
  const onlinePayments = await expectOk(`/payments?order=${onlineOrder._id}`, { token: customer.token });
  assert.equal(onlinePayments.data.filter((payment) => ['paid', 'completed'].includes(payment.status)).length, 1, 'Repeated online confirmation must not duplicate paid payments');
  const pendingOnlinePayment = onlinePayments.data.find((payment) => payment.status === 'pending');
  assert.ok(pendingOnlinePayment);
  await expectStatus(`/payments/${pendingOnlinePayment._id}`, 409, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'paid' },
  });

  const retryOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online' },
  })).data;
  const failedTransactionId = `failed-${suffix}`;
  const failedPayment = await request(`/payments/${retryOrder._id}`, {
    token: customer.token,
    method: 'POST',
    body: { simulateFailure: true, transactionId: failedTransactionId },
  });
  assert.equal(failedPayment.response.status, 402);
  await expectStatus(`/payments/${retryOrder._id}`, 409, {
    token: customer.token,
    method: 'POST',
    body: { transactionId: failedTransactionId },
  });
  const retriedPayment = await request(`/payments/${retryOrder._id}`, {
    token: customer.token,
    method: 'POST',
    body: { transactionId: `retry-${suffix}` },
  });
  assert.equal(retriedPayment.response.status, 201, 'Failed mock payments must be retryable');

  const cancelledOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  await expectOk(`/orders/${cancelledOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'cancelled' } });
  await expectStatus(`/payments/${cancelledOrder._id}`, 409, { token: customer.token, method: 'POST', body: {} });
  await expectStatus('/payments', 409, {
    token: admin.token,
    method: 'POST',
    body: { order: cancelledOrder._id, amount: 1, method: 'cash' },
  });
  const cancelledDelivery = await expectOk(`/deliveries?order=${cancelledOrder._id}`, { token: customer.token });
  await expectStatus(`/deliveries/${cancelledDelivery.data[0]._id}`, 409, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'delivered' },
  });

  const deliveryOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: product._id, quantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const deliveryRows = await expectOk(`/deliveries?order=${deliveryOrder._id}`, { token: customer.token });
  const deliveryId = deliveryRows.data[0]._id;
  await expectStatus(`/deliveries/${deliveryId}`, 409, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  await expectOk(`/orders/${deliveryOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'processing' } });
  await expectOk(`/orders/${deliveryOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectOk(`/deliveries/${deliveryId}`, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  const repeatedDeliveryUpdate = await expectOk(`/deliveries/${deliveryId}`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'delivered' },
  });
  assert.equal(repeatedDeliveryUpdate.data.status, 'delivered', 'Repeated delivery completion must be idempotent');
  const deliveryCompletedOrder = (await expectOk(`/orders/${deliveryOrder._id}`, { token: customer.token })).data;
  assert.equal(deliveryCompletedOrder.status, 'delivered');
  assert.equal(deliveryCompletedOrder.paymentStatus, 'paid', 'Delivery completion must use the shared COD payment transition');

  const codPaymentList = await expectOk(`/payments?order=${order._id}`, { token: admin.token });
  const codPayment = codPaymentList.data.find((item) => item.status === 'paid');
  assert.ok(codPayment);
  await expectOk(`/payments/${codPayment._id}`, { token: admin.token, method: 'PATCH', body: { status: 'completed' } });
  await expectStatus('/payments', 409, {
    token: admin.token,
    method: 'POST',
    body: { order: order._id, amount: 1, method: 'cash' },
  });

  const authTestEmail = `auth-${suffix}@example.com`;
  const authTestPassword = 'AuthE2ETest123!';
  await expectOk('/auth/register', {
    method: 'POST',
    body: { name: 'Auth Test User', email: authTestEmail, password: authTestPassword, role: 'customer' },
  });
  const authTestUser = await login(authTestEmail, authTestPassword, 'customer');
  await expectStatus('/auth/me', 400, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: `changed-${suffix}@example.com` },
  });
  await expectStatus('/auth/me', 400, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { password: 'ChangedE2E123!' },
  });
  await expectStatus('/auth/me', 401, {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: `changed-${suffix}@example.com`, currentPassword: 'WrongCurrent123!' },
  });
  const changedEmail = `changed-${suffix}@example.com`;
  await expectOk('/auth/me', {
    token: authTestUser.token,
    method: 'PATCH',
    body: { email: changedEmail, currentPassword: authTestPassword },
  });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const newPassword = 'ChangedE2E123!';
  await expectOk('/auth/me', {
    token: authTestUser.token,
    method: 'PATCH',
    body: { password: newPassword, currentPassword: authTestPassword },
  });
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await expectStatus('/auth/me', 401, { token: authTestUser.token });
  await expectStatus('/auth/login', 401, {
    method: 'POST',
    body: { email: changedEmail, password: authTestPassword },
  });
  const refreshedAuthUser = await login(changedEmail, newPassword, 'customer');
  await expectOk('/auth/me', { token: refreshedAuthUser.token });

  const preOrderProduct = (await expectOk(`/products/${otherBrandProduct._id}`, { token: admin.token })).data;
  const originalAvailability = preOrderProduct.availabilityStatus;
  const preOrderOpeningStock = preOrderProduct.stock;
  const preOrderQuantity = Math.max(2, preOrderProduct.minOrderQuantity);
  await expectOk(`/products/${preOrderProduct._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { availabilityStatus: 'pre-order' },
  });
  const preOrder = (await expectOk('/orders', {
    token: customer.token,
    method: 'POST',
    body: { items: [{ product: preOrderProduct._id, quantity: preOrderOpeningStock + preOrderQuantity }], paymentMethod: 'cod', shippingAddress: 'Lakeside, Pokhara, Nepal' },
  })).data;
  const stockAfterPreOrder = (await expectOk(`/products/${preOrderProduct._id}`, { token: admin.token })).data.stock;
  assert.equal(stockAfterPreOrder, 0);
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'processing' } });
  await expectStatus(`/orders/${preOrder._id}/status`, 409, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectOk('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: preOrderProduct._id, type: 'add', quantity: preOrderQuantity, reason: 'E2E pre-order fulfillment' },
  });
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'shipped' } });
  await expectOk(`/orders/${preOrder._id}/status`, { token: admin.token, method: 'PATCH', body: { status: 'delivered' } });
  const fulfilledProduct = (await expectOk(`/products/${preOrderProduct._id}`, { token: admin.token })).data;
  assert.equal(fulfilledProduct.stock, 0, 'Shipping must deduct the pre-order remainder');
  await expectOk('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: preOrderProduct._id, type: 'set', quantity: preOrderOpeningStock, reason: 'E2E stock restoration' },
  });
  await expectOk(`/products/${preOrderProduct._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { availabilityStatus: originalAvailability || 'in-stock' },
  });

  const purchaseQuantity = 4;
  const purchaseUnitCost = product.costPrice + 17;
  const purchasesBefore = (await expectOk(`/reports/purchases?from=${day}&to=${day}`, { token: admin.token })).data.data;
  const previousPurchase = purchasesBefore.find((row) => row.sku === product.sku);
  const previousPurchaseQuantity = previousPurchase?.quantity || 0;
  const previousPurchaseCost = previousPurchase?.totalCost || 0;
  const stockBeforePurchase = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  const purchaseOrder = (await expectOk('/purchase-orders', {
    token: admin.token,
    method: 'POST',
    body: { supplier: supplier.user._id, product: product._id, quantity: purchaseQuantity, unitCost: purchaseUnitCost },
  })).data;
  const supplierRequests = await expectOk('/purchase-orders?limit=100', { token: supplier.token });
  const supplierPurchase = supplierRequests.data.find((item) => item._id === purchaseOrder._id);
  assert.ok(supplierPurchase, 'Supplier must see its purchase request');
  assert.equal(Object.hasOwn(supplierPurchase.product, 'costPrice'), false);
  assert.equal(Object.hasOwn(supplierPurchase.createdBy, 'email'), false);
  const acceptedPurchase = (await expectOk(`/purchase-orders/${purchaseOrder._id}/status`, {
    token: supplier.token,
    method: 'PATCH',
    body: { status: 'accepted' },
  })).data;
  assert.equal(Object.hasOwn(acceptedPurchase.product, 'costPrice'), false);
  assert.equal(Object.hasOwn(acceptedPurchase.createdBy, 'email'), false);
  await expectStatus(`/purchase-orders/${purchaseOrder._id}/status`, 403, {
    token: supplier.token,
    method: 'PATCH',
    body: { status: 'delivered' },
  });
  await expectStatus(`/purchase-orders/${purchaseOrder._id}/status`, 403, {
    token: supplier.token,
    method: 'PATCH',
    body: { status: 'cancelled' },
  });
  await expectOk(`/purchase-orders/${purchaseOrder._id}/status`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'delivered' },
  });
  const stockAfterPurchase = (await expectOk(`/products/${product._id}`, { token: admin.token })).data.stock;
  assert.equal(stockAfterPurchase, stockBeforePurchase + purchaseQuantity);
  const purchasesAfter = (await expectOk(`/reports/purchases?from=${day}&to=${day}`, { token: admin.token })).data.data;
  const receivedPurchase = purchasesAfter.find((row) => row.sku === product.sku);
  assert.equal(receivedPurchase.quantity - previousPurchaseQuantity, purchaseQuantity);
  assert.equal(receivedPurchase.totalCost - previousPurchaseCost, purchaseQuantity * purchaseUnitCost);
  const salesVsPurchases = (await expectOk(`/reports/sales-vs-purchases?from=${day}&to=${day}`, { token: admin.token })).data.data;
  assert.ok(salesVsPurchases.length);
  const csv = await request(`/reports/sales-vs-purchases/export?from=${day}&to=${day}`, { token: admin.token });
  assert.equal(csv.response.status, 200);
  assert.match(csv.response.headers.get('content-type') || '', /text\/csv/);

  const cancelledPurchase = (await expectOk('/purchase-orders', {
    token: admin.token,
    method: 'POST',
    body: { supplier: supplier.user._id, product: product._id, quantity: 1, unitCost: purchaseUnitCost },
  })).data;
  await expectStatus(`/purchase-orders/${cancelledPurchase._id}/status`, 403, {
    token: supplier.token,
    method: 'PATCH',
    body: { status: 'cancelled' },
  });
  await expectOk(`/purchase-orders/${cancelledPurchase._id}/status`, {
    token: admin.token,
    method: 'PATCH',
    body: { status: 'cancelled' },
  });

  const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || 'uploads');
  const existingUploadFiles = fs.existsSync(uploadDirectory) ? fs.readdirSync(uploadDirectory) : [];
  const invalidImageForm = new FormData();
  invalidImageForm.append('image', new Blob(['<html>not an image</html>'], { type: 'image/png' }), 'fake.html');
  await expectStatus('/uploads', 400, { token: admin.token, method: 'POST', form: invalidImageForm });
  const filesAfterInvalidUpload = fs.existsSync(uploadDirectory) ? fs.readdirSync(uploadDirectory) : [];
  assert.deepEqual(filesAfterInvalidUpload, existingUploadFiles, 'Rejected image uploads must be removed from disk');
  const validImageForm = new FormData();
  validImageForm.append('image', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'should-be-renamed.html');
  const uploadedImage = (await expectOk('/uploads', { token: admin.token, method: 'POST', form: validImageForm })).data;
  assert.match(uploadedImage.url, /\.png$/, 'Upload extension must be based on verified bytes');
  const staticRoot = api.replace(/\/api\/?$/, '');
  const staticResponse = await fetch(`${staticRoot}${uploadedImage.url}`);
  assert.equal(staticResponse.status, 200);
  assert.equal(staticResponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(staticResponse.headers.get('content-security-policy'), "default-src 'none'; sandbox");
  const savedUploadPath = path.resolve(uploadDirectory, path.basename(uploadedImage.filename));
  assert.ok(savedUploadPath.startsWith(`${uploadDirectory}${path.sep}`), 'Upload cleanup path must remain inside upload directory');
  fs.unlinkSync(savedUploadPath);

  const invalidStock = await request('/inventory/update-stock', {
    token: admin.token,
    method: 'POST',
    body: { productId: product._id, type: 'remove', quantity: stockAfterPurchase + 1, reason: 'E2E negative-stock rejection' },
  });
  assert.equal(invalidStock.response.status, 409);

  await expectOk(`/products/${product._id}`, {
    token: admin.token,
    method: 'PATCH',
    body: { supplier: originalProductSupplierId },
  });

  const productionServer = await startTestServer('production', 'true');
  try {
    await new Promise((resolve) => setTimeout(resolve, 50));
    const productionCustomer = await login(email, customerPassword, 'customer', productionServer.base);
    const productionOrder = (await expectOk('/orders', {
      token: productionCustomer.token,
      method: 'POST',
      body: { items: [{ product: otherBrandProduct._id, quantity: otherQuantity }], paymentMethod: 'online' },
      base: productionServer.base,
    })).data;
    await expectStatus(`/payments/${productionOrder._id}`, 403, {
      token: productionCustomer.token,
      method: 'POST',
      body: {},
      base: productionServer.base,
    });

    const writeAttempts = [];
    for (let index = 0; index < 3; index += 1) {
      writeAttempts.push(await request('/orders', { token: productionCustomer.token, method: 'POST', base: productionServer.base }));
    }
    assert.equal(writeAttempts.at(-1).response.status, 429, 'Write requests must have a stricter rate limit');
    let finalRead;
    for (let index = 0; index < 14; index += 1) {
      finalRead = await request('/products', { token: productionCustomer.token, base: productionServer.base });
    }
    assert.equal(finalRead.response.status, 429, 'General API requests must be rate limited');
    assert.match(productionServer.logs(), /GET \/api\/health.*200/, 'Production must use combined request logging');
    assert.doesNotMatch(productionServer.logs(), /Non-production mode/, 'Production startup must not log the non-production warning');
    await expectOk(`/orders/${productionOrder._id}/status`, {
      token: admin.token,
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
  } finally {
    await stopServer(productionServer.child);
  }

  const developmentServer = await startTestServer('development');
  try {
    assert.match(
      developmentServer.logs(),
      /Non-production mode has detailed errors enabled and mock online payments enabled/,
      'Non-production startup must warn that detailed errors and mock payments are enabled',
    );
  } finally {
    await stopServer(developmentServer.child);
  }

  for (const stock of startingStocks) {
    await expectOk('/inventory/update-stock', {
      token: admin.token,
      method: 'POST',
      body: { productId: stock.productId, type: 'set', quantity: stock.quantity, reason: 'adjustment', notes: 'E2E test stock restoration' },
    });
  }

  console.log('E2E passed: order limits/discount/tax, payment authorization/cancellation/overpayment/idempotency/mock-off, product and supplier privacy, purchase permissions, upload signature/cleanup/headers, auth password/JWT controls, query sanitizing, shared delivery completion/idempotency, feedback immutability, rate limits/CORS/proxy/errors/logging, seed guards, CSV safety, stock, reports and invoice flow.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
