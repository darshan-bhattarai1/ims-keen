
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '../..');

function resolveUploadDirectory() {
  const isVercel = process.env.VERCEL === '1';

  const directory = isVercel
    ? '/tmp/uploads'
    : path.resolve(backendRoot, process.env.UPLOAD_DIR || 'uploads');

  if (path.basename(directory) !== 'uploads') {
    throw new Error('UPLOAD_DIR must point to a dedicated directory named uploads');
  }

  fs.mkdirSync(directory, { recursive: true });

  const stats = fs.lstatSync(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new Error('UPLOAD_DIR must be a real directory, not a symbolic link');
  }

  const realDirectory = fs.realpathSync(directory);

  if (path.basename(realDirectory) !== 'uploads' || realDirectory === path.parse(realDirectory).root) {
    throw new Error('UPLOAD_DIR must resolve to a dedicated uploads directory');
  }

  return realDirectory;
}

module.exports = { backendRoot, resolveUploadDirectory };
