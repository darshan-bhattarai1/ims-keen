const express = require('express');
const orders = require('../controllers/ordersController');
const { allowRoles, requireVerifiedCustomer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const mongoose = require('mongoose');
const { orderCreate, orderStatus } = require('../validation/schemas');

const router = express.Router();
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid order ID' }));
router.get('/', validateQueryEnums({ status: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'] }), orders.listOrders);
router.post('/', allowRoles('admin', 'customer'), requireVerifiedCustomer, validate(orderCreate), orders.createOrder);
router.post('/:id/cancel', allowRoles('customer'), requireVerifiedCustomer, orders.cancelOwnOrder);
router.post('/:id/reorder', allowRoles('customer'), requireVerifiedCustomer, orders.reorder);
router.get('/:id/invoice', allowRoles('admin', 'customer'), orders.invoice);
router.get('/:id', orders.getOrder);
router.patch('/:id/status', allowRoles('admin'), validate(orderStatus), orders.updateOrderStatus);

module.exports = router;
