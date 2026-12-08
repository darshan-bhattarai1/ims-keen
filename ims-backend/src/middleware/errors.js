function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';
  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((item) => item.message).join(', ');
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid resource identifier';
  } else if (err.code === 11000) {
    status = 409;
    message = `${Object.keys(err.keyPattern || {})[0] || 'Value'} already exists`;
  } else if (err.name === 'MulterError') {
    status = 400;
    message = err.message;
  }
  if (status === 500) {
    console.error(err);
    if (!['development', 'test'].includes(process.env.NODE_ENV)) message = 'Internal server error';
  }
  res.status(status).json({ message });
}

module.exports = { notFound, errorHandler };
