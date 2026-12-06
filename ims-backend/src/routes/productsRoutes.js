const express = require('express');
const products = require('../controllers/productsController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const validateQueryEnums = require('../middleware/validateQueryEnums');
const { productCreate, productUpdate } = require('../validation/schemas');

const router = express.Router();
router.get('/', validateQueryEnums({ brand: ['NK Gold', 'Action Flame'], stockStatus: ['low-stock', 'out-of-stock', 'in-stock'] }), products.listProducts);
router.get('/:id', products.getProduct);
router.post('/', allowRoles('admin'), validate(productCreate), products.createProduct);
router.patch('/:id', allowRoles('admin'), validate(productUpdate), products.updateProduct);
router.put('/:id', allowRoles('admin'), validate(productUpdate), products.updateProduct);
router.delete('/:id', allowRoles('admin'), products.deleteProduct);

module.exports = router;
