const fs = require('node:fs/promises');
const path = require('node:path');
const { asyncHandler } = require('./shared');

const imageTypes = [
  { extension: '.jpg', mime: 'image/jpeg', matches: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { extension: '.png', mime: 'image/png', matches: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { extension: '.gif', mime: 'image/gif', matches: (bytes) => ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii')) },
  { extension: '.webp', mime: 'image/webp', matches: (bytes) => bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' },
];

exports.uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Select an image to upload' });
  const handle = await fs.open(req.file.path, 'r');
  const bytes = Buffer.alloc(16);
  try {
    const { bytesRead } = await handle.read(bytes, 0, 16, 0);
    const header = bytes.subarray(0, bytesRead);
    const verifiedType = imageTypes.find((type) => type.matches(header) && type.mime === req.file.mimetype);
    if (!verifiedType) {
      await handle.close();
      await fs.unlink(req.file.path);
      return res.status(400).json({ message: 'Image content does not match an allowed image type' });
    }
    await handle.close();
    const filename = `${path.parse(req.file.filename).name}${verifiedType.extension}`;
    const destination = path.join(path.dirname(req.file.path), filename);
    await fs.rename(req.file.path, destination);
    res.status(201).json({
      data: { url: `/uploads/${filename}`, filename, size: req.file.size },
    });
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
});
