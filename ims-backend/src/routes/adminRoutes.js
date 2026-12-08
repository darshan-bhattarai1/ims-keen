const express = require('express');
const mongoose = require('mongoose');
const account = require('../controllers/accountController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { messageCreate, returnUpdate, productRequestUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid ID' }));
router.get('/messages', account.adminListMessages);
router.post('/messages/:id/reply', validate(messageCreate), account.adminReply);
router.get('/returns', validateQueryEnums({ status: ['pending', 'approved', 'rejected', 'refunding', 'refunded'] }), account.adminListReturns);
router.patch('/returns/:id', validate(returnUpdate), account.adminUpdateReturn);
router.get('/product-requests', account.adminListProductRequests);
router.patch('/product-requests/:id', validate(productRequestUpdate), account.adminUpdateProductRequest);

module.exports = router;
