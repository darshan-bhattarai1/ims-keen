const { User, Product, Order, Feedback, asyncHandler } = require('./shared');

exports.dashboard = asyncHandler(async (_req, res) => {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
  sixMonthsAgo.setHours(0, 0, 0, 0);
  const [activeProducts, activeCustomers, newOrders, revenue, monthlyRows, categoryRows, recentOrders, recentFeedback, reorderAlerts] = await Promise.all([
    Product.countDocuments({ isActive: true }),
    User.countDocuments({ role: 'customer', isActive: true }),
    Order.countDocuments({ status: { $in: ['pending', 'processing'] } }),
    Order.aggregate([{ $match: { paymentStatus: 'paid', status: { $ne: 'cancelled' } } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
    Order.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo }, status: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      { $group: { _id: { month: { $dateToString: { format: '%b', date: '$createdAt', timezone: 'Asia/Kathmandu' } }, brand: '$items.brand', sortMonth: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'Asia/Kathmandu' } } }, revenue: { $sum: '$items.lineTotal' } } },
      { $sort: { '_id.sortMonth': 1 } },
    ]),
    Product.aggregate([
      { $match: { isActive: true } }, { $lookup: { from: 'categories', localField: 'category', foreignField: '_id', as: 'category' } },
      { $unwind: { path: '$category', preserveNullAndEmptyArrays: true } },
      { $group: { _id: '$category.name', stock: { $sum: '$stock' } } }, { $sort: { stock: -1 } },
    ]),
    Order.find().sort({ createdAt: -1 }).limit(8).populate('customer', 'name'),
    Feedback.find().sort({ createdAt: -1 }).limit(8).populate('user', 'name'),
    Product.find({ isActive: true, $expr: { $lte: ['$stock', '$minStock'] } }).select('name sku stock minStock availabilityStatus').sort({ stock: 1 }).limit(10),
  ]);
  const monthMap = new Map();
  monthlyRows.forEach((row) => {
    const month = row._id.month || 'Other';
    const values = monthMap.get(row._id.sortMonth) || { month, nkGold: 0, actionFlame: 0 };
    if (row._id.brand === 'NK Gold') values.nkGold += row.revenue;
    if (row._id.brand === 'Action Flame') values.actionFlame += row.revenue;
    monthMap.set(row._id.sortMonth, values);
  });
  const monthlySales = [...monthMap.values()];
  const stockByCategory = categoryRows.map((row) => ({ name: row._id || 'Uncategorized', stock: row.stock }));
  const summary = { totalRevenue: revenue[0]?.total || 0, newOrders, activeProducts, activeCustomers };
  res.json({ data: { summary, ...summary, monthlySales, stockByCategory, recentOrders, recentFeedback, reorderAlerts } });
});
