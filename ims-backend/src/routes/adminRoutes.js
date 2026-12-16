const express = require('express');
const mongoose = require('mongoose');
const account = require('../controllers/accountController');
const adminAccess = require('../controllers/adminAccessController');
const { allowRoles, requireSuperAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const {
  messageCreate,
  returnUpdate,
  productRequestUpdate,
  adminAccessReview,
  adminAccessLevelUpdate,
  adminInvitationCreate,
} = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid ID' }));
router.get('/access', requireSuperAdmin, adminAccess.overview);
router.post('/access/invitations', requireSuperAdmin, validate(adminInvitationCreate), adminAccess.createInvitation);
router.patch('/access/invitations/:id/revoke', requireSuperAdmin, adminAccess.revokeInvitation);
router.patch('/access/requests/:id', requireSuperAdmin, validate(adminAccessReview), adminAccess.reviewRequest);
router.patch('/access/admins/:id/role', requireSuperAdmin, validate(adminAccessLevelUpdate), adminAccess.updateAdminAccessLevel);
router.patch('/access/admins/:id/revoke', requireSuperAdmin, adminAccess.revokeAccess);
router.get('/messages', account.adminListMessages);
router.get('/messages/unread-count', account.adminUnreadMessageCount);
router.post('/messages/:id/read', account.adminMarkMessageRead);
router.get('/messages/:id/customer-history', account.adminMessageCustomerHistory);
router.post('/messages/:id/reply', validate(messageCreate), account.adminReply);
router.get('/returns', validateQueryEnums({ status: ['pending', 'approved', 'rejected', 'refunding', 'refunded'] }), account.adminListReturns);
router.patch('/returns/:id', validate(returnUpdate), account.adminUpdateReturn);
router.get('/product-requests', account.adminListProductRequests);
router.patch('/product-requests/:id', validate(productRequestUpdate), account.adminUpdateProductRequest);

module.exports = router;
