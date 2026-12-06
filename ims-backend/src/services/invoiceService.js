function buildInvoice(order, payment) {
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const lines = order.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.sku)}</td><td>${item.quantity}</td><td>NPR ${item.unitPrice.toFixed(2)}</td><td>NPR ${item.lineTotal.toFixed(2)}</td></tr>`).join('');
  const customerName = order.customer?.name || '';
  const customerEmail = order.customer?.email || '';
  const address = order.shippingAddress || order.customer?.address || '';
  const paymentStatus = payment?.status || order.paymentStatus;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${escapeHtml(order.orderNumber)}</title><style>body{font:14px Arial;margin:40px;color:#222}h1{color:#b91c1c}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}th{background:#f5f5f5}.total{text-align:right;font-size:18px;font-weight:bold}@media print{button{display:none}body{margin:12mm}}</style></head><body><h1>NK Gupta Stores</h1><p>Pokhara, Nepal · NPR</p><h2>Invoice ${escapeHtml(order.orderNumber)}</h2><p>Customer: ${escapeHtml(customerName)} · ${escapeHtml(customerEmail)}<br>Address: ${escapeHtml(address)}<br>Date: ${order.createdAt.toLocaleDateString('en-NP')}</p><table><thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>${lines}</tbody></table><p>Payment: ${escapeHtml(order.paymentMethod)} / ${escapeHtml(paymentStatus)}</p><p class="total">Total: NPR ${order.total.toFixed(2)}</p><button onclick="window.print()">Print invoice</button></body></html>`;
}

module.exports = { buildInvoice };
