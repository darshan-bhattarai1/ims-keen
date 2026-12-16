require('dotenv').config();
if (!process.env.MONGODB_URI) {
  console.error('Unable to start API: MONGODB_URI is required; set it in ims-backend/.env.');
  process.exit(1);
}
const jwtPlaceholder = 'replace-with-a-long-random-secret';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32 || process.env.JWT_SECRET === jwtPlaceholder) {
  console.error('Unable to start API: JWT_SECRET must be at least 32 characters and must not be the .env.example placeholder.');
  process.exit(1);
}
if (['development', 'test'].includes(process.env.NODE_ENV)) {
  const mockPayments = process.env.ALLOW_MOCK_PAYMENTS === 'true' ? 'enabled' : 'disabled';
  console.warn(`WARNING: Non-production mode has detailed errors enabled and mock online payments ${mockPayments}; set NODE_ENV=production before deployment.`);
}
const app = require('./app');
const connectDB = require('./config/db');
const MessageThread = require('./models/MessageThread');

const port = Number(process.env.PORT) || 5055;

async function start() {
  await connectDB();
  await MessageThread.updateMany(
    { adminReadAt: { $exists: false } },
    [{ $set: { adminReadAt: { $ifNull: ['$updatedAt', { $ifNull: ['$createdAt', new Date()] }] } } }],
  );
  const server = app.listen(port, () => console.log(`IMS API listening on port ${port}`));
  const shutdown = (signal) => {
    console.log(`${signal} received; closing server`);
    server.close(async () => {
      const mongoose = require('mongoose');
      await mongoose.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((error) => {
  console.error('Unable to start API:', error.message);
  process.exit(1);
});
