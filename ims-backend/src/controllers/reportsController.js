const { User, Product, StockMovement, Order, asyncHandler } = require('./shared');

function reportRange(query) {
  const dateOnly = (value, endOfDay = false) => /^\d{4}-\d{2}-\d{2}$/.test(value || '')
    ? new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}+05:45`)
    : new Date(value);
  const from = query.from ? dateOnly(query.from) : new Date(Date.now() - 30 * 86400000);
  const to = query.to ? dateOnly(query.to, true) : new Date();
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    const error = new Error('Invalid report date range');
    error.status = 400;
    throw error;
  }
  return { from, to };
}


const netLineRevenue = {
  $cond: [
    { $gt: ['$subtotal', 0] },
    { $multiply: ['$items.lineTotal', { $divide: [{ $max: [0, { $subtract: ['$subtotal', { $ifNull: ['$discount', 0] }] }] }, '$subtotal'] }] },
    0,
  ],
};

const purchaseUnitCost = {
  $ifNull: [
    '$unitCost',
    {
      $let: {
        vars: {
          matchedVariant: {
            $first: {
              $filter: {
                input: { $ifNull: ['$product.variants', []] },
                as: 'variant',
                cond: { $eq: ['$$variant._id', '$variantId'] },
              },
            },
          },
        },
        in: { $ifNull: ['$$matchedVariant.costPrice', '$product.costPrice'] },
      },
    },
  ],
};

exports.salesReport = asyncHandler(async (req, res) => {
  const { from, to } = reportRange(req.query);
  const match = { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } };
  const orderRows = await Order.aggregate([
    { $match: match }, { $unwind: '$items' },
    ...(req.query.brand ? [{ $match: { 'items.brand': req.query.brand } }] : []),
    { $group: { _id: { date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kathmandu' } }, brand: '$items.brand', variantSku: '$items.sku', variantLabel: '$items.variantLabel' }, revenue: { $sum: netLineRevenue }, orderIds: { $addToSet: '$_id' } } },
    { $project: { date: '$_id.date', brand: '$_id.brand', variantSku: '$_id.variantSku', variantLabel: '$_id.variantLabel', revenue: { $round: ['$revenue', 2] }, orderCount: { $size: '$orderIds' } } },
    { $sort: { date: 1, brand: 1, variantSku: 1 } },
  ]);
  const revenue = Math.round(orderRows.reduce((sum, row) => sum + row.revenue, 0) * 100) / 100;
  const orderCounts = await Order.aggregate([
    { $match: match },
    { $unwind: '$items' },
    ...(req.query.brand ? [{ $match: { 'items.brand': req.query.brand } }] : []),
    { $group: { _id: '$_id' } },
    { $count: 'orderCount' },
  ]);
  const orderCount = orderCounts[0]?.orderCount || 0;
  const data = orderRows.map((row) => ({ ...row, _id: undefined }));
  res.json({ data: { data, from, to, revenue, totalRevenue: revenue, orderCount, averageOrderValue: orderCount ? revenue / orderCount : 0 } });
});

exports.purchasesReport = asyncHandler(async (req, res) => {
  const { from, to } = reportRange(req.query);
  const match = { type: 'purchase', createdAt: { $gte: from, $lte: to } };
  const rows = await StockMovement.aggregate([
    { $match: match },
    { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } }, { $unwind: '$product' },
    ...(req.query.brand ? [{ $match: { 'product.brand': req.query.brand } }] : []),
    { $group: { _id: { product: '$product.name', sku: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$variantSku', ''] } }, 0] }, '$variantSku', '$product.sku'] }, variantLabel: '$variantLabel', brand: '$product.brand', date: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kathmandu' } } }, quantity: { $sum: '$quantity' }, totalCost: { $sum: { $multiply: ['$quantity', purchaseUnitCost] } } } },
    { $project: { name: '$_id.product', sku: '$_id.sku', variantLabel: '$_id.variantLabel', brand: '$_id.brand', date: '$_id.date', quantity: 1, totalCost: 1 } },
    { $sort: { date: -1 } },
  ]);
  res.json({ data: { data: rows } });
});

exports.salesVsPurchasesReport = asyncHandler(async (req, res) => {
  const { from, to } = reportRange(req.query);
  const [sales, purchases] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      ...(req.query.brand ? [{ $match: { 'items.brand': req.query.brand } }] : []),
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kathmandu' } }, revenue: { $sum: netLineRevenue } } },
    ]),
    StockMovement.aggregate([
      { $match: { type: 'purchase', createdAt: { $gte: from, $lte: to } } },
      { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'product' } },
      { $unwind: '$product' },
      ...(req.query.brand ? [{ $match: { 'product.brand': req.query.brand } }] : []),
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kathmandu' } }, purchaseCost: { $sum: { $multiply: ['$quantity', purchaseUnitCost] } } } },
    ]),
  ]);
  const rows = new Map();
  sales.forEach((row) => rows.set(row._id, { date: row._id, salesRevenue: row.revenue, purchaseCost: 0 }));
  purchases.forEach((row) => {
    const item = rows.get(row._id) || { date: row._id, salesRevenue: 0, purchaseCost: 0 };
    item.purchaseCost = row.purchaseCost;
    rows.set(row._id, item);
  });
  res.json({ data: { data: [...rows.values()].sort((a, b) => a.date.localeCompare(b.date)), from, to } });
});

exports.topProductsReport = asyncHandler(async (req, res) => {
  const { from, to } = reportRange(req.query);
  const rows = await Order.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } } }, { $unwind: '$items' },
    ...(req.query.brand ? [{ $match: { 'items.brand': req.query.brand } }] : []),
    { $group: { _id: { name: '$items.name', sku: '$items.sku', variantLabel: '$items.variantLabel', brand: '$items.brand' }, quantitySold: { $sum: '$items.quantity' }, revenue: { $sum: '$items.lineTotal' } } },
    { $project: { name: '$_id.name', sku: '$_id.sku', variantLabel: '$_id.variantLabel', brand: '$_id.brand', quantitySold: 1, revenue: 1 } },
    { $sort: { quantitySold: -1 } }, { $limit: 20 },
  ]);
  res.json({ data: { data: rows } });
});

exports.customersReport = asyncHandler(async (req, res) => {
  const { from, to } = reportRange(req.query);
  const rows = await Order.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } } },
    { $group: { _id: '$customer', orderCount: { $sum: 1 }, totalSpent: { $sum: '$total' } } },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'customer' } }, { $unwind: '$customer' },
    { $project: { name: '$customer.name', email: '$customer.email', orderCount: 1, totalSpent: 1 } },
    { $sort: { totalSpent: -1 } },
  ]);
  res.json({ data: { data: rows } });
});

exports.exportReport = asyncHandler(async (req, res) => {
  const handlers = { sales: exports.salesReport, purchases: exports.purchasesReport, 'sales-vs-purchases': exports.salesVsPurchasesReport, inventory: require('./inventoryController').inventoryReport, customers: exports.customersReport, 'top-products': exports.topProductsReport };
  if (!handlers[req.params.report]) return res.status(404).json({ message: 'Report not found' });
  const response = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(payload) { this.payload = payload; },
  };
  await handlers[req.params.report](req, response, (error) => { throw error; });
  if (response.code && response.code >= 400) return res.status(response.code).json(response.payload);
  const rows = response.payload?.data?.data || (Array.isArray(response.payload?.data) ? response.payload.data : []);
  if (!rows.length) return res.type('text/csv').attachment(`${req.params.report}.csv`).send('No records\n');
  const keys = Object.keys(rows[0]).filter((key) => key !== '_id' && key !== '__v');
  const csv = [keys.map(escapeCsvCell).join(','), ...rows.map((row) => keys.map((key) => escapeCsvCell(row[key])).join(','))].join('\n');
  res.type('text/csv').attachment(`${req.params.report}.csv`).send(csv);
});

function escapeCsvCell(value) {
  const text = value && typeof value === 'object' ? (value.name || JSON.stringify(value)) : String(value ?? '');
  return `"${text.replace(/"/g, '""').replace(/^[\t\r\n=+\-@]/, "'$&")}"`;
}

exports.escapeCsvCell = escapeCsvCell;
