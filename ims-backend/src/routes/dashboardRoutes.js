const express = require('express');
const dashboard = require('../controllers/dashboardController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();
router.get('/', allowRoles('admin'), dashboard.dashboard);

module.exports = router;
