const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const path = require('path');
const crypto = require('crypto');
const uploads = require('../controllers/uploadsController');
const { allowRoles } = require('../middleware/auth');

const { resolveUploadDirectory } = require('../config/uploads');

const router = express.Router();
const uploadDirectory = resolveUploadDirectory();
const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDirectory),
  filename: (_req, _file, callback) => callback(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.upload`),
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) {
      return callback(Object.assign(new Error('Only JPEG, PNG, WEBP and GIF images are allowed'), { status: 400 }));
    }
    return callback(null, true);
  },
});

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many image uploads; try again later' },
});

router.post('/message-image', allowRoles('admin', 'customer'), uploadLimiter, upload.single('image'), uploads.uploadImage);
router.post('/', allowRoles('admin'), uploadLimiter, upload.single('image'), uploads.uploadImage);

module.exports = router;
