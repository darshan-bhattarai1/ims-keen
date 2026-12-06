const express = require('express');
const customers = require('../controllers/customersController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { personCreate, personUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.get('/', customers.list);
router.post('/', validate(personCreate), customers.create);
router.patch('/:id', validate(personUpdate), customers.update);
router.put('/:id', validate(personUpdate), customers.update);
router.delete('/:id', customers.deactivate);

module.exports = router;
