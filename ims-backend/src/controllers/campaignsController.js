const Campaign = require('../models/Campaign');
const asyncHandler = require('../utils/asyncHandler');

exports.list = asyncHandler(async (_req, res) => {
  const data = await Campaign.find().populate('products', 'name sku').sort({ startsAt: -1 });
  res.json({ data });
});

exports.create = asyncHandler(async (req, res) => {
  const data = await Campaign.create(req.body);
  res.status(201).json({ data });
});

exports.update = asyncHandler(async (req, res) => {
  const existing = await Campaign.findById(req.params.id);
  if (!existing) return res.status(404).json({ message: 'Campaign not found' });
  const startsAt = req.body.startsAt || existing.startsAt;
  const endsAt = req.body.endsAt || existing.endsAt;
  if (startsAt >= endsAt) return res.status(400).json({ message: 'End date must be after start date' });
  Object.assign(existing, req.body);
  await existing.save();
  res.json({ data: existing });
});

exports.remove = asyncHandler(async (req, res) => {
  const campaign = await Campaign.findByIdAndDelete(req.params.id);
  if (!campaign) return res.status(404).json({ message: 'Campaign not found' });
  res.json({ message: 'Campaign deleted' });
});
