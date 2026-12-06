const { Settings, asyncHandler } = require('./shared');

exports.getSettings = asyncHandler(async (_req, res) => {
  const data = await Settings.findOneAndUpdate({ key: 'store' }, { $setOnInsert: { key: 'store' } }, { new: true, upsert: true });
  res.json({ data });
});

exports.updateSettings = asyncHandler(async (req, res) => {
  const fields = ['companyName', 'phone', 'address', 'currency', 'brands', 'businessHours', 'notifications'];
  const patch = Object.fromEntries(fields.filter((key) => key !== 'notifications' && req.body[key] !== undefined).map((key) => [key, req.body[key]]));
  for (const [key, value] of Object.entries(req.body.notifications || {})) patch[`notifications.${key}`] = value;
  const data = await Settings.findOneAndUpdate({ key: 'store' }, { $set: patch, $setOnInsert: { key: 'store' } }, { new: true, upsert: true, runValidators: true });
  res.json({ data });
});
