const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Product = require('../src/models/Product');
const StockMovement = require('../src/models/StockMovement');
const User = require('../src/models/User');
const Settings = require('../src/models/Settings');
const Notification = require('../src/models/Notification');
const inventoryController = require('../src/controllers/inventoryController');

async function testVariantStockRollbackIsScoped() {
  const originalFindById = Product.findById;
  const originalFindOneAndUpdate = Product.findOneAndUpdate;
  const originalUpdateOne = Product.updateOne;
  const originalCreateMovement = StockMovement.create;
  const productId = new mongoose.Types.ObjectId();
  const variantId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const variant = { id: variantId, _id: variantId, stock: 3, lowStockLevel: 1, sku: 'TEST-1', label: 'Test' };
  const currentProduct = {
    id: productId,
    _id: productId,
    variants: Object.assign([variant], { id: (id) => String(id) === String(variantId) ? variant : null }),
    minStock: 1,
  };
  const updatedVariant = { ...variant, stock: 5 };
  const updatedProduct = {
    ...currentProduct,
    variants: Object.assign([updatedVariant], { id: (id) => String(id) === String(variantId) ? updatedVariant : null }),
  };
  let rollbackFilter;
  const movementError = new Error('Simulated stock movement write failure');
  Product.findById = async () => currentProduct;
  Product.findOneAndUpdate = async () => updatedProduct;
  Product.updateOne = async (filter) => { rollbackFilter = filter; return { matchedCount: 0 }; };
  StockMovement.create = async () => { throw movementError; };

  try {
    let forwardedError;
    await inventoryController.adjustStock({
      body: { productId, variantId, type: 'set', quantity: 5 },
      user: { id: adminId },
    }, {}, (error) => { forwardedError = error; });
    assert.equal(forwardedError, movementError, 'Stock movement failures must still be reported');
    assert.deepEqual(rollbackFilter.variants.$elemMatch, { _id: variantId, stock: 5 },
      'Rollback must only restore the same variant if its stock still has the value written by this request');
  } finally {
    Product.findById = originalFindById;
    Product.findOneAndUpdate = originalFindOneAndUpdate;
    Product.updateOne = originalUpdateOne;
    StockMovement.create = originalCreateMovement;
  }
}

async function testNotificationFailureDoesNotFailStockAdjustment() {
  const originalFindById = Product.findById;
  const originalFindOneAndUpdate = Product.findOneAndUpdate;
  const originalCreateMovement = StockMovement.create;
  const originalFindSettings = Settings.findOne;
  const originalFindUsers = User.find;
  const originalInsertNotifications = Notification.insertMany;
  const originalConsoleError = console.error;
  const productId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const currentProduct = { id: productId, _id: productId, variants: [], stock: 10, minStock: 5, name: 'Test product' };
  const updatedProduct = { ...currentProduct, stock: 4 };
  const notificationError = new Error('Simulated notification write failure');
  const loggedErrors = [];
  let movement;
  Product.findById = async () => currentProduct;
  Product.findOneAndUpdate = async () => updatedProduct;
  StockMovement.create = async (data) => { movement = data; return data; };
  Settings.findOne = () => ({ select: async () => ({ notifications: { lowStock: true } }) });
  User.find = () => ({ select: async () => [{ id: adminId }] });
  Notification.insertMany = async () => { throw notificationError; };
  console.error = (...args) => { loggedErrors.push(args); };

  try {
    const response = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    let forwardedError;
    await inventoryController.adjustStock({
      body: { productId, type: 'set', quantity: 4 },
      user: { id: adminId },
    }, response, (error) => { forwardedError = error; });
    assert.equal(forwardedError, undefined, 'Notification failures must not make a completed stock adjustment fail');
    assert.equal(response.statusCode, 201);
    assert.equal(response.body.data.product.stock, 4);
    assert.ok(movement, 'The stock movement must be persisted before notifying administrators');
    assert.equal(loggedErrors[0][1], notificationError, 'Notification failures must be logged explicitly');
  } finally {
    Product.findById = originalFindById;
    Product.findOneAndUpdate = originalFindOneAndUpdate;
    StockMovement.create = originalCreateMovement;
    Settings.findOne = originalFindSettings;
    User.find = originalFindUsers;
    Notification.insertMany = originalInsertNotifications;
    console.error = originalConsoleError;
  }
}

async function runInventoryReliabilityTests() {
  await testVariantStockRollbackIsScoped();
  await testNotificationFailureDoesNotFailStockAdjustment();
}

if (require.main === module) {
  runInventoryReliabilityTests()
    .then(() => console.log('Inventory rollback test passed'))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = runInventoryReliabilityTests;
