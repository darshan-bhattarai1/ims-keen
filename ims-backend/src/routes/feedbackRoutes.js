const express = require('express');
const feedback = require('../controllers/feedbackController');
const { allowRoles, requireVerifiedCustomer } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { feedbackCreate, feedbackUpdate } = require('../validation/schemas');

const router = express.Router();
router.get('/', allowRoles('admin', 'customer'), validateQueryEnums({ status: ['pending', 'published', 'rejected', 'visible', 'hidden'] }), feedback.listFeedback);
router.get('/product-ratings', allowRoles('admin'), feedback.productRatings);
router.post('/', allowRoles('customer'), requireVerifiedCustomer, validate(feedbackCreate), feedback.createFeedback);
router.patch('/:id', allowRoles('admin', 'customer'), validate(feedbackUpdate), feedback.updateFeedback);
router.put('/:id', allowRoles('admin', 'customer'), validate(feedbackUpdate), feedback.updateFeedback);

module.exports = router;
