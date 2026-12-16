const express = require('express');
const rateLimit = require('express-rate-limit');
const publicController = require('../controllers/publicController');
const validate = require('../middleware/validate');
const validateQuery = require('../middleware/validateQuery');
const { orderTracking } = require('../validation/schemas');
const router = express.Router();
router.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).set('Cache-Control', 'no-store').json({ message: 'Too many requests; try again later' }),
}));
router.use((req, res, next) => {
  if (req.method === 'GET') res.set('Cache-Control', 'public, max-age=60');
  next();
});
router.get('/products', validateQuery(publicController.publicProductQuery), publicController.listProducts);
router.get('/products/:id', publicController.getProduct);
router.get('/categories', publicController.categories);
router.get('/brands', publicController.brands);
router.get('/new', validateQuery(publicController.publicProductQuery), publicController.newProducts);
router.get('/top-sales', validateQuery(publicController.publicProductQuery), publicController.topSales);
router.get('/top-products', validateQuery(publicController.publicProductQuery), publicController.topProducts);
router.get('/campaigns', publicController.campaigns);
router.get('/currency', publicController.currency);
router.get('/legal-documents', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, publicController.legalDocuments);
router.post('/track', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false }), validate(orderTracking), publicController.trackOrder);

module.exports = router;
