const express = require('express');
const mongoose = require('mongoose');
const customers = require('../controllers/customersController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { personCreate, personUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.param('id', (req, res, next, id) => mongoose.isValidObjectId(id) ? next() : res.status(400).json({ message: 'Invalid customer ID' }));
router.get('/', customers.list);
router.get('/:id/profile', customers.profile);
router.post('/', validate(personCreate), customers.create);
router.patch('/:id', validate(personUpdate), customers.update);
router.put('/:id', validate(personUpdate), customers.update);
router.delete('/:id', customers.deactivate);

module.exports = router;
