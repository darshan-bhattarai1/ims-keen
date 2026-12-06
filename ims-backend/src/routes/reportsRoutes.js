const express = require('express');
const reports = require('../controllers/reportsController');
const inventory = require('../controllers/inventoryController');
const { allowRoles } = require('../middleware/auth');
const validateQueryEnums = require('../middleware/validateQueryEnums');

const router = express.Router();
router.use(allowRoles('admin'));
const reportQuery = validateQueryEnums({ brand: ['NK Gold', 'Action Flame'], stockStatus: ['low-stock', 'out-of-stock', 'in-stock'] });
router.get('/sales', reportQuery, reports.salesReport);
router.get('/purchases', reportQuery, reports.purchasesReport);
router.get('/sales-vs-purchases', reportQuery, reports.salesVsPurchasesReport);
router.get('/top-products', reportQuery, reports.topProductsReport);
router.get('/inventory', reportQuery, inventory.inventoryReport);
router.get('/customers', reportQuery, reports.customersReport);
router.get('/:report/export', reportQuery, reports.exportReport);

module.exports = router;
