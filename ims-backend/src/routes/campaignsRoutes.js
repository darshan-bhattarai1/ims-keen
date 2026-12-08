const express = require('express');
const mongoose = require('mongoose');
const campaigns = require('../controllers/campaignsController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { campaignCreate, campaignUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid campaign ID' }));
router.get('/', campaigns.list);
router.post('/', validate(campaignCreate), campaigns.create);
router.patch('/:id', validate(campaignUpdate), campaigns.update);
router.put('/:id', validate(campaignUpdate), campaigns.update);
router.delete('/:id', campaigns.remove);

module.exports = router;
