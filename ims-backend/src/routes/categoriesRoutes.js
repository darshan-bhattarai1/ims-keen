const express = require('express');
const categories = require('../controllers/categoriesController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { categoryCreate, categoryUpdate } = require('../validation/schemas');

const router = express.Router();
router.get('/', categories.listCategories);
router.post('/', allowRoles('admin'), validate(categoryCreate), categories.createCategory);
router.patch('/:id', allowRoles('admin'), validate(categoryUpdate), categories.updateCategory);
router.put('/:id', allowRoles('admin'), validate(categoryUpdate), categories.updateCategory);
router.delete('/:id', allowRoles('admin'), categories.deleteCategory);

module.exports = router;
