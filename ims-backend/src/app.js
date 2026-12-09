const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const { protect } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errors');
const sanitizeQuery = require('./middleware/sanitizeQuery');
const asyncHandler = require('./utils/asyncHandler');
const connectDB = require('./config/db');

const { resolveUploadDirectory } = require('./config/uploads');

const uploadDirectory = resolveUploadDirectory();

const app = express();
const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5180').split(',').map((origin) => origin.trim());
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
    return callback(Object.assign(new Error('Origin is not allowed by CORS'), { status: 403 }));
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(sanitizeQuery);
if (process.env.NODE_ENV !== 'test') app.use(morgan(process.env.NODE_ENV === 'development' ? 'dev' : 'combined'));
const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path.startsWith('/public/') && req.method === 'GET',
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
app.get('/api/health', asyncHandler(async (_req, res) => {
  await connectDB();
  res.json({ status: 'ok', service: 'ims-backend' });
}));
app.use('/api', asyncHandler(async (_req, _res, next) => {
  await connectDB();
  next();
}));
app.use('/api/public', require('./routes/publicRoutes'));
app.use('/uploads', express.static(uploadDirectory, {
  fallthrough: false,
  maxAge: '1d',
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  },
}));
app.use('/demo-images', express.static(path.join(__dirname, '../public/demo-images'), {
  fallthrough: false,
  maxAge: '1d',
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  },
}));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api', protect);
app.use('/api/account', require('./routes/accountRoutes'));
app.use('/api/campaigns', require('./routes/campaignsRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/categories', require('./routes/categoriesRoutes'));
app.use('/api/products', require('./routes/productsRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/customers', require('./routes/customersRoutes'));
app.use('/api/orders', require('./routes/ordersRoutes'));
app.use('/api/payments', require('./routes/paymentsRoutes'));
app.use('/api/deliveries', require('./routes/deliveriesRoutes'));
app.use('/api/feedback', require('./routes/feedbackRoutes'));
app.use('/api/reports', require('./routes/reportsRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/uploads', require('./routes/uploadsRoutes'));
app.use(notFound);
app.use(errorHandler);

module.exports = app;
