const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const uploads = require('../controllers/uploadsController');
const { allowRoles } = require('../middleware/auth');

const router = express.Router();
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });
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

router.post('/', allowRoles('admin'), upload.single('image'), uploads.uploadImage);

module.exports = router;
