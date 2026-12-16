function superAdminEmail() {
  return String(process.env.SUPER_ADMIN_EMAIL || process.env.SEED_ADMIN_EMAIL || 'admin@example.com')
    .trim()
    .toLowerCase();
}

function isSuperAdmin(user) {
  if (user?.role !== 'admin') return false;
  if (typeof user.isSuperAdmin === 'boolean') return user.isSuperAdmin;
  return Boolean(superAdminEmail())
    && String(user.email || '').trim().toLowerCase() === superAdminEmail();
}

module.exports = { isSuperAdmin, superAdminEmail };
