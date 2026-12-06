const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');

const DUMMY_PASSWORD_HASH = '$2a$12$dQQQVtoomBPXa6DKWQzIeuekSGDVyve74RE8EjxISkNmyjrDr4QKa';

function tokenFor(user) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    algorithm: 'HS256',
  });
}

exports.register = asyncHandler(async (req, res) => {
  const { name, email, password, phone, address, companyName } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: 'Name, email and password are required' });
  if (String(password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
  const role = req.body.role === 'supplier' ? 'supplier' : 'customer';
  if (role === 'supplier' && !companyName) return res.status(400).json({ message: 'Business name is required for suppliers' });
  const user = await User.create({ name, email, password, phone, address, companyName, role });
  res.status(201).json({ data: user, token: tokenFor(user) });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password, role } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  const passwordMatches = user ? await user.comparePassword(password) : await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
  if (!user || !user.isActive || !passwordMatches || (role && user.role !== role)) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  res.json({ data: user, token: tokenFor(user) });
});

exports.me = asyncHandler(async (req, res) => res.json({ data: req.user }));

exports.updateMe = asyncHandler(async (req, res) => {
  const allowed = ['name', 'phone', 'address', 'companyName'];
  for (const key of allowed) if (req.body[key] !== undefined) req.user[key] = req.body[key];
  const changingCredentials = req.body.email !== undefined || req.body.password !== undefined;
  if (changingCredentials) {
    const userWithPassword = await User.findById(req.user.id).select('+password');
    if (!userWithPassword || !(await userWithPassword.comparePassword(req.body.currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
  }
  if (req.body.email !== undefined) req.user.email = String(req.body.email).toLowerCase().trim();
  if (req.body.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    req.user.password = req.body.password;
  }
  await req.user.save();
  res.json({ data: req.user });
});
