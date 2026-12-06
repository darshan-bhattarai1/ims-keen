function sanitizeQuery(req, res, next) {
  const entries = Object.entries(req.query || {});
  const unsafe = entries.some(([key, value]) => key.startsWith('$') || key.includes('.') || (value !== null && typeof value === 'object'));
  if (unsafe) return res.status(400).json({ message: 'Query parameters must use simple keys and values' });
  return next();
}

module.exports = sanitizeQuery;
