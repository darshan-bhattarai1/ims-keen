const Order = require('../models/Order');
const Payment = require('../models/Payment');
const Delivery = require('../models/Delivery');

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
    { $set: update },
    { new: true },
  );
  if (!order) throw Object.assign(new Error('Order status changed concurrently; reload and retry'), { status: 409 });

  await Delivery.findOneAndUpdate(
    { order: order.id },
    { $set: { status: 'delivered', deliveredAt: now } },
  );
  if (current.paymentMethod === 'cod') {
    await Payment.findOneAndUpdate(
      { order: order.id, status: { $nin: ['paid', 'completed'] } },
      { $set: { status: 'paid', paidAt: now } },
    );
  }
  return order;
}

module.exports = { markOrderDelivered };
