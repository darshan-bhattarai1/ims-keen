const express = require('express');
const settings = require('../controllers/settingsController');
const { allowRoles } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { settingsUpdate } = require('../validation/schemas');

const router = express.Router();
router.use(allowRoles('admin'));
router.get('/', settings.getSettings);
router.put('/', validate(settingsUpdate), settings.updateSettings);

module.exports = router;
