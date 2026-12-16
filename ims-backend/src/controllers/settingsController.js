const { Settings, asyncHandler } = require('./shared');

exports.getSettings = asyncHandler(async (_req, res) => {
  const data = await Settings.findOneAndUpdate({ key: 'store' }, { $setOnInsert: { key: 'store' } }, { new: true, upsert: true });
  res.json({ data });
});

exports.updateSettings = asyncHandler(async (req, res) => {
  const fields = ['companyName', 'phone', 'address', 'currency', 'brands', 'businessHours', 'notifications', 'currencyRates', 'advertisedProducts', 'advertisedProduct', 'sponsoredAds'];
  const patch = Object.fromEntries(fields.filter((key) => key !== 'notifications' && req.body[key] !== undefined).map((key) => [key, req.body[key]]));
  for (const [key, value] of Object.entries(req.body.notifications || {})) patch[`notifications.${key}`] = value;
  for (const [key, value] of Object.entries(req.body.legalDocuments || {})) patch[`legalDocuments.${key}`] = value;
  if (req.body.advertisedProducts !== undefined) {
    patch.advertisedProduct = null;
  } else if (req.body.advertisedProduct !== undefined) {
    patch.advertisedProducts = req.body.advertisedProduct ? [req.body.advertisedProduct] : [];
    patch.advertisedProduct = null;
  }
  if (patch.currencyRates) patch.currencyRates = { ...patch.currencyRates, updatedAt: new Date() };
  const data = await Settings.findOneAndUpdate({ key: 'store' }, { $set: patch, $setOnInsert: { key: 'store' } }, { new: true, upsert: true, runValidators: true });
  res.json({ data });
});
