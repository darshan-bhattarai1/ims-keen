const { User, Order, asyncHandler, escapeRegex, pagination, omitPassword } = require('./shared');

exports.listPeople = (role) => asyncHandler(async (req, res) => {
  const filter = { role };
  if (req.query.search) {
    const search = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: search }, { email: search }, { phone: search }];
  }
  if (req.query.active !== undefined) filter.isActive = req.query.active !== 'false';
  const { page, limit, skip } = require('../utils/api').pagination(req.query);
  const [people, total] = await Promise.all([
    User.find(filter, omitPassword).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  const data = await Promise.all(people.map(async (person) => {
    const item = person.toObject();
    if (role === 'customer') {
      const [orderCount, spent] = await Promise.all([
        Order.countDocuments({ customer: person.id }),
        Order.aggregate([{ $match: { customer: person._id, paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
      ]);
      item.orderCount = orderCount;
      item.totalSpent = spent[0]?.total || 0;
    }
    return item;
  }));
  return res.json({ data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

exports.createPerson = (role) => asyncHandler(async (req, res) => {
  const { name, email, password, phone, address } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: 'Name, email and password are required' });
  if (String(password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
  const data = await User.create({ name, email, password, phone, address, role });
  res.status(201).json({ data });
});

exports.updatePerson = (role) => asyncHandler(async (req, res) => {
  const person = await User.findOne({ _id: req.params.id, role });
  if (!person) return res.status(404).json({ message: `${role} not found` });
  for (const key of ['name', 'phone', 'address', 'isActive']) {
    if (req.body[key] !== undefined) person[key] = req.body[key];
  }
  if (req.body.email !== undefined) {
    const nextEmail = String(req.body.email).toLowerCase().trim();
    if (nextEmail !== person.email) {
      person.email = nextEmail;
      person.emailVerified = false;
      person.emailVerifiedAt = null;
      person.googleId = undefined;
    }
  }
  if (req.body.active !== undefined) person.isActive = Boolean(req.body.active);
  if (req.body.password !== undefined) {
    if (String(req.body.password).length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    person.password = req.body.password;
  }
  await person.save();
  res.json({ data: person });
});

exports.deletePerson = (role) => asyncHandler(async (req, res) => {
  const person = await User.findOneAndUpdate({ _id: req.params.id, role }, { isActive: false }, { new: true });
  if (!person) return res.status(404).json({ message: `${role} not found` });
  res.json({ data: person, message: `${role} deactivated` });
});
