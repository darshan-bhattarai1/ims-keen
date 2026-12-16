const express = require('express');
const mongoose = require('mongoose');
const account = require('../controllers/accountController');
const adminAccess = require('../controllers/adminAccessController');
const { allowRoles, requireVerifiedCustomer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const {
  profileUpdate,
  addressCreate,
  addressUpdate,
  wishlistProduct,
  messageCreate,
  returnCreate,
  productRequestCreate,
  currencyPreference,
  adminAccessRequestCreate,
} = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('customer'));
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid ID' }));
router.param('productId', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid product ID' }));

router.get('/profile', account.getProfile);
router.patch('/profile', validate(profileUpdate), account.updateProfile);
router.post('/admin-access-request', validate(adminAccessRequestCreate), adminAccess.requestAccess);
router.get('/addresses', account.listAddresses);
router.post('/addresses', requireVerifiedCustomer, validate(addressCreate), account.addAddress);
router.patch('/addresses/:id', requireVerifiedCustomer, validate(addressUpdate), account.updateAddress);
router.delete('/addresses/:id', requireVerifiedCustomer, account.deleteAddress);
router.patch('/addresses/:id/default', requireVerifiedCustomer, account.setDefaultAddress);
router.get('/wishlist', account.listWishlist);
router.post('/wishlist', validate(wishlistProduct), account.addWishlist);
router.delete('/wishlist/:productId', account.removeWishlist);
router.get('/recently-viewed', account.listRecentlyViewed);
router.post('/recently-viewed/:productId', account.addRecentlyViewed);
router.get('/notifications', account.listNotifications);
router.patch('/notifications/:id/read', account.markNotificationRead);
router.get('/messages', account.getMessages);
router.post('/messages', validate(messageCreate), account.sendMessage);
router.get('/returns', account.listReturns);
router.post('/returns', requireVerifiedCustomer, validate(returnCreate), account.createReturn);
router.get('/product-requests', account.listProductRequests);
router.post('/product-requests', requireVerifiedCustomer, validate(productRequestCreate), account.createProductRequest);
router.put('/settings/currency', validate(currencyPreference), async (req, res, next) => {
  try {
    req.user.currencyPreference = req.body.currencyPreference;
    await req.user.save();
    return res.json({ data: { currencyPreference: req.user.currencyPreference } });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
