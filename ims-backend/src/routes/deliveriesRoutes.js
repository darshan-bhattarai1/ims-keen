const express = require('express');
const deliveries = require('../controllers/deliveriesController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { deliveryCreate, deliveryUpdate } = require('../validation/schemas');

const router = express.Router();
router.get('/', allowRoles('admin', 'customer'), validateQueryEnums({ status: ['pending', 'packed', 'in_transit', 'delivered', 'failed', 'returned'] }), deliveries.listDeliveries);
router.post('/', allowRoles('admin'), validate(deliveryCreate), deliveries.createDelivery);
router.patch('/:id', allowRoles('admin'), validate(deliveryUpdate), deliveries.updateDelivery);

module.exports = router;
