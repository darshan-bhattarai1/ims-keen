const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { protect } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errors');
const sanitizeQuery = require('./middleware/sanitizeQuery');

const app = express();
const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((origin) => origin.trim());
if (origins.includes('*')) throw new Error('CLIENT_ORIGIN cannot be * while credentialed CORS is enabled');

function proxySetting(value) {
  if (value === undefined || value === '') return false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  const hopCount = Number(value);
  return Number.isInteger(hopCount) && hopCount >= 0 ? hopCount : value;
}

app.disable('x-powered-by');
app.set('trust proxy', proxySetting(process.env.TRUST_PROXY));
app.set('query parser', 'extended');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes('*') || origins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeQuery);
if (process.env.NODE_ENV !== 'test') app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ message: 'Too many requests; try again later' }),
});
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.API_WRITE_RATE_LIMIT) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method),
  handler: (_req, res) => res.status(429).json({ message: 'Too many write requests; try again later' }),
});
app.use('/api', requestLimiter, writeLimiter);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'ims-backend' }));
app.use('/uploads', express.static(path.resolve(process.env.UPLOAD_DIR || 'uploads'), {
  fallthrough: false,
  maxAge: '1d',
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  },
}));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api', protect);
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/categories', require('./routes/categoriesRoutes'));
app.use('/api/products', require('./routes/productsRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/customers', require('./routes/customersRoutes'));
app.use('/api/suppliers', require('./routes/suppliersRoutes'));
app.use('/api/orders', require('./routes/ordersRoutes'));
app.use('/api/purchase-orders', require('./routes/purchaseOrdersRoutes'));
app.use('/api/payments', require('./routes/paymentsRoutes'));
app.use('/api/deliveries', require('./routes/deliveriesRoutes'));
app.use('/api/feedback', require('./routes/feedbackRoutes'));
app.use('/api/reports', require('./routes/reportsRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/uploads', require('./routes/uploadsRoutes'));
app.use(notFound);
app.use(errorHandler);

module.exports = app;
