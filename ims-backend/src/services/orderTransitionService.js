const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Delivery = require('../models/Delivery');
const Notification = require('../models/Notification');

async function markOrderDelivered(orderId) {
  const current = await Order.findById(orderId);
  if (!current) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (current.status !== 'shipped') {
    throw Object.assign(new Error(`Only shipped orders can be delivered; order is ${current.status}`), { status: 409 });
  }

  const now = new Date();
  const update = { status: 'delivered' };
  if (current.paymentMethod === 'cod') {
    update.paymentStatus = 'paid';
    update.paidAmount = current.total;
  }
  const order = await Order.findOneAndUpdate(
    { _id: current.id, status: 'shipped' },
    { $set: update, $push: { timeline: { status: 'delivered' } } },
    { new: true },
  );
  if (!order) throw Object.assign(new Error('Order status changed concurrently; reload and retry'), { status: 409 });

  await Delivery.findOneAndUpdate(
    { order: order.id },
    { $set: { status: 'delivered', deliveredAt: now } },
  );
  if (current.paymentMethod === 'cod') {
    const payments = await Payment.find({ order: order.id });
    const paid = payments
      .filter((payment) => payment.kind !== 'refund' && ['paid', 'completed'].includes(payment.status))
      .reduce((sum, payment) => sum + payment.amount, 0);
    if (paid < order.total) {
      await Payment.create({
        order: order.id,
        customer: order.customer,
        amount: Math.round((order.total - paid) * 100) / 100,
        method: 'cod',
        status: 'paid',
        paidAt: now,
      });
    }
  }
  await Notification.create({
    user: order.customer,
    type: 'order',
    message: `Order ${order.orderNumber} status: delivered`,
    resourceId: order.id,
  });
  return order;
}

module.exports = { markOrderDelivered };
