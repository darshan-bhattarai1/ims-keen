const express = require('express');
const orders = require('../controllers/ordersController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { orderCreate, orderStatus } = require('../validation/schemas');

const router = express.Router();
router.get('/', validateQueryEnums({ status: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'] }), orders.listOrders);
router.post('/', allowRoles('admin', 'customer'), validate(orderCreate), orders.createOrder);
router.get('/:id/invoice', allowRoles('admin', 'customer'), orders.invoice);
router.get('/:id', orders.getOrder);
router.patch('/:id/status', allowRoles('admin'), validate(orderStatus), orders.updateOrderStatus);

module.exports = router;
