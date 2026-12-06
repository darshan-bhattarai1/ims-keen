function pagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

async function sendPage(res, query, filter, Model, projection, populate) {
  const { page, limit, skip } = pagination(query);
  let cursor = Model.find(filter, projection).sort({ createdAt: -1 }).skip(skip).limit(limit);
  if (populate) cursor = cursor.populate(populate);
  const [items, total] = await Promise.all([cursor, Model.countDocuments(filter)]);
  return res.json({
    data: items,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { pagination, sendPage, escapeRegex };
