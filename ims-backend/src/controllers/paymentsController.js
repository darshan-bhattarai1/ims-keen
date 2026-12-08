const { Order, Payment, asyncHandler, sendPage, validId, netPaid, updatePaymentStatus } = require('./shared');

const paidStatuses = ['paid', 'completed'];

async function syncOrderPaymentStatus(orderId) {
  const order = await Order.findById(orderId);
  if (!order) return;
  const payments = await Payment.find({ order: orderId });
  updatePaymentStatus(order, payments);
  await order.save();
}

exports.listPayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'customer') filter.customer = req.user.id;
  else if (req.query.customer && validId(req.query.customer)) filter.customer = req.query.customer;
  if (req.query.order && validId(req.query.order)) filter.order = req.query.order;
  if (req.query.status) filter.status = req.query.status;
  return sendPage(res, req.query, filter, Payment, null, [{ path: 'order', select: 'orderNumber total status' }, { path: 'customer', select: 'name email' }]);
});

exports.createPayment = asyncHandler(async (req, res) => {
  const { order: orderId, amount, method, transactionId } = req.body;
  if (!validId(orderId)) return res.status(400).json({ message: 'A valid order is required' });
  const order = await Order.findById(orderId);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (order.status === 'cancelled') return res.status(409).json({ message: 'Payments cannot be recorded for a cancelled order' });
  if (order.paymentStatus === 'refunded') return res.status(409).json({ message: 'A refunded order cannot accept another payment' });
  if (!['cash', 'card', 'bank_transfer', 'esewa', 'khalti', 'other'].includes(method)) return res.status(400).json({ message: 'Invalid payment method' });
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return res.status(400).json({ message: 'Payment amount must be greater than zero' });

  const existing = await Payment.find({ order: order.id });
  if (existing.some((payment) => payment.kind === 'refund' || payment.status === 'refunded')) {
    return res.status(409).json({ message: 'An order with a refund cannot accept additional payments' });
  }
  const recordedPaid = netPaid(existing);
  await Order.updateOne(
    { _id: order.id, $or: [{ paidAmount: { $exists: false } }, { paidAmount: { $lt: recordedPaid } }] },
    { $set: { paidAmount: recordedPaid } },
  );
  const claimed = await Order.findOneAndUpdate({
    _id: order.id,
    status: { $ne: 'cancelled' },
    $expr: { $lte: [{ $add: ['$paidAmount', value] }, '$total'] },
  }, { $inc: { paidAmount: value } }, { new: true });
  if (!claimed) return res.status(409).json({ message: 'Payment exceeds the outstanding order balance' });

  let payment;
  try {
    payment = await Payment.create({
      order: order.id, customer: order.customer, amount: value, method, transactionId,
      status: 'paid', paidAt: new Date(),
    });
  } catch (error) {
    await Order.updateOne({ _id: order.id, paidAmount: { $gte: value } }, { $inc: { paidAmount: -value } });
    await syncOrderPaymentStatus(order.id);
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Transaction ID has already been recorded' });
    }
    throw error;
  }
  await syncOrderPaymentStatus(order.id);
  const updatedOrder = await Order.findById(order.id).select('paymentStatus');
  res.status(201).json({ data: payment, orderPaymentStatus: updatedOrder.paymentStatus });
});

exports.confirmPayment = asyncHandler(async (req, res) => {
  const orderFilter = { _id: req.params.orderId };
  if (req.user.role === 'customer') orderFilter.customer = req.user.id;
  const order = await Order.findOne(orderFilter);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (order.status === 'cancelled') return res.status(409).json({ message: 'Payments cannot be confirmed for a cancelled order' });
  if (order.paymentMethod === 'cod') return res.status(400).json({ message: 'Cash-on-delivery is paid when the order is delivered' });
  if (order.total === 0) {
    const freeOrder = await Order.findOneAndUpdate(
      { _id: order.id, status: { $ne: 'cancelled' } },
      { $set: { paymentStatus: 'paid', paidAmount: 0 } },
      { new: true },
    );
    return res.json({ message: 'No payment is due', data: { order: freeOrder, payment: null } });
  }
  if (!mockPaymentsAllowed()) return res.status(403).json({ message: 'Mock online payments are disabled' });

  if (order.paymentStatus === 'refunded') return res.status(409).json({ message: 'A refunded order cannot accept another payment' });
  const existing = await Payment.find({ order: order.id });
  if (existing.some((payment) => payment.kind === 'refund' || payment.status === 'refunded')) {
    return res.status(409).json({ message: 'An order with a refund cannot accept additional payments' });
  }
  const recordedPaid = netPaid(existing);
  await Order.updateOne(
    { _id: order.id, paidAmount: { $exists: false } },
    { $set: { paidAmount: recordedPaid } },
  );
  if (order.paidAmount < recordedPaid) {
    await Order.updateOne({ _id: order.id, paidAmount: { $lt: recordedPaid } }, { $set: { paidAmount: recordedPaid } });
    order.paidAmount = recordedPaid;
  }
  if (order.paymentStatus === 'paid' || order.paidAmount >= order.total) {
    return res.json({ data: { order, payment: existing[0] || null } });
  }

  const failed = req.body.simulateFailure === true || req.body.status === 'failed';
  const amount = order.total - order.paidAmount;
  if (failed) {
    let payment;
    try {
      payment = await Payment.create({
        order: order.id, customer: order.customer, amount, method: 'online',
        status: 'failed', transactionId: req.body.transactionId || '',
      });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'Transaction ID has already been recorded' });
      throw error;
    }
    return res.status(402).json({
      message: 'Mock online payment failed; you can retry it',
      data: { payment, order },
    });
  }

  const claimed = await Order.findOneAndUpdate({
    _id: order.id,
    status: { $ne: 'cancelled' },
    paymentStatus: { $ne: 'paid' },
    $expr: { $lt: ['$paidAmount', '$total'] },
  }, { $set: { paidAmount: order.total, paymentStatus: 'paid' } }, { new: true });
  if (!claimed) {
    const latest = await Order.findById(order.id);
    if (latest?.status === 'cancelled') return res.status(409).json({ message: 'Payments cannot be confirmed for a cancelled order' });
    if (latest?.paymentStatus === 'paid') {
      const payment = await Payment.findOne({ order: order.id, kind: { $ne: 'refund' }, status: { $in: paidStatuses } });
      return res.json({ data: { order: latest, payment } });
    }
    return res.status(409).json({ message: 'Payment status changed concurrently; reload and retry' });
  }

  try {
    const payment = await Payment.create({
      order: order.id, customer: order.customer, amount, method: 'online',
      status: 'paid', transactionId: req.body.transactionId || '', paidAt: new Date(),
    });
    return res.status(201).json({
      message: 'Mock online payment confirmed',
      data: { payment, order: claimed },
    });
  } catch (error) {
    await Order.updateOne(
      { _id: order.id, paymentStatus: 'paid', paidAmount: order.total },
      { $set: { paidAmount: order.paidAmount, paymentStatus: order.paidAmount > 0 ? 'partial' : 'unpaid' } },
    );
    await syncOrderPaymentStatus(order.id);
    if (error.code === 11000) return res.status(409).json({ message: 'Transaction ID has already been recorded' });
    throw error;
  }
});

exports.updatePayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id);
  if (!payment) return res.status(404).json({ message: 'Payment not found' });
  if (payment.kind === 'refund') return res.status(409).json({ message: 'Refund records cannot be modified' });
  if (!['pending', 'completed', 'paid', 'failed', 'refunded'].includes(req.body.status)) return res.status(400).json({ message: 'Invalid payment status' });
  if (paidStatuses.includes(req.body.status) && !paidStatuses.includes(payment.status)) {
    return res.status(409).json({ message: 'Use the payment creation or confirmation endpoint to record a payment' });
  }
  payment.status = req.body.status;
  payment.paidAt = paidStatuses.includes(payment.status) ? new Date() : null;
  await payment.save();
  const order = await Order.findById(payment.order);
  const payments = await Payment.find({ order: payment.order });
  updatePaymentStatus(order, payments);
  await order.save();
  res.json({ data: payment, orderPaymentStatus: order.paymentStatus });
});

function mockPaymentsAllowed() {
  return ['development', 'test'].includes(process.env.NODE_ENV)
    && process.env.ALLOW_MOCK_PAYMENTS === 'true';
}
