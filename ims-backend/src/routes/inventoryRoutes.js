const express = require('express');
const inventory = require('../controllers/inventoryController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { stockUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.get('/', validateQueryEnums({ brand: ['NK Gold', 'Action Flame'], stockStatus: ['low-stock', 'out-of-stock', 'in-stock'] }), inventory.inventoryReport);
router.get('/movements', inventory.listMovements);
router.post('/update-stock', validate(stockUpdate), inventory.adjustStock);
router.post('/adjustments', validate(stockUpdate), inventory.adjustStock);
router.get('/report', validateQueryEnums({ brand: ['NK Gold', 'Action Flame'], stockStatus: ['low-stock', 'out-of-stock', 'in-stock'] }), inventory.inventoryReport);

module.exports = router;
