const express = require('express');
const payments = require('../controllers/paymentsController');
const { allowRoles, requireVerifiedCustomer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { paymentCreate, paymentConfirm, paymentUpdate } = require('../validation/schemas');

const router = express.Router();
router.get('/', allowRoles('admin', 'customer'), validateQueryEnums({ status: ['pending', 'completed', 'paid', 'failed', 'refunded'] }), payments.listPayments);
router.post('/', allowRoles('admin'), validate(paymentCreate), payments.createPayment);
router.post('/:orderId', allowRoles('admin', 'customer'), requireVerifiedCustomer, validate(paymentConfirm), payments.confirmPayment);
router.patch('/:id', allowRoles('admin'), validate(paymentUpdate), payments.updatePayment);

module.exports = router;
