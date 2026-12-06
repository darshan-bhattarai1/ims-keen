const express = require('express');
const purchaseOrders = require('../controllers/purchaseOrdersController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { purchaseOrderCreate, purchaseOrderStatus } = require('../validation/schemas');

const router = express.Router();
router.get('/', allowRoles('admin', 'supplier'), validateQueryEnums({ status: ['requested', 'accepted', 'delivered', 'cancelled'] }), purchaseOrders.listPurchaseOrders);
router.post('/', allowRoles('admin'), validate(purchaseOrderCreate), purchaseOrders.createPurchaseOrder);
router.patch('/:id/status', allowRoles('admin', 'supplier'), validate(purchaseOrderStatus), purchaseOrders.updatePurchaseOrderStatus);

module.exports = router;
