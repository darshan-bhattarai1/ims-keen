function superAdminEmail() {
  return String(process.env.SUPER_ADMIN_EMAIL || process.env.SEED_ADMIN_EMAIL || 'admin@example.com')
    .trim()
    .toLowerCase();
}

function isSuperAdmin(user) {
  return user?.role === 'admin'
    && Boolean(superAdminEmail())
    && String(user.email || '').trim().toLowerCase() === superAdminEmail();
}

module.exports = { isSuperAdmin, superAdminEmail };
