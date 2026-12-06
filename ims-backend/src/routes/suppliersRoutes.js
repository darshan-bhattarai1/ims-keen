const express = require('express');
const suppliers = require('../controllers/suppliersController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { supplierCreate, personUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.get('/', suppliers.list);
router.post('/', validate(supplierCreate), suppliers.create);
router.patch('/:id', validate(personUpdate), suppliers.update);
router.put('/:id', validate(personUpdate), suppliers.update);
router.delete('/:id', suppliers.deactivate);

module.exports = router;
