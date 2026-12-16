const AdminActivity = require('../models/AdminActivity');

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function logAdminActivity(req, res, next) {
  if (req.user?.role !== 'admin' || !MUTATION_METHODS.has(req.method)) return next();

  res.once('finish', () => {
    AdminActivity.create({
      actor: req.user._id,
      actorName: req.user.name,
      actorEmail: req.user.email,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
    }).catch((error) => console.error('Unable to record administrator activity:', error));
  });
  return next();
}

module.exports = logAdminActivity;
