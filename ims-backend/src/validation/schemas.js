const { z } = require('zod');

const email = z.string().trim().email().max(254);
const password = z.string().min(8).max(128);
const text = (max = 500) => z.string().trim().max(max);
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID');
const positiveInt = z.coerce.number().int().min(1);
const nonNegative = z.coerce.number().min(0);
const optionalText = (max = 500) => text(max).optional();
const imageUrl = optionalText(1000).refine(
  (value) => value === undefined || value === '' || value.startsWith('/uploads/') || value.startsWith('https://'),
  'Image URL must use /uploads/ or https://',
);

const authRegister = z.object({
  name: text(120).min(2),
  email,
  password,
  phone: optionalText(30),
  address: optionalText(),
  companyName: optionalText(160),
  role: z.enum(['customer', 'supplier']).optional(),
}).superRefine((value, context) => {
  if (value.role === 'supplier' && !value.companyName) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['companyName'], message: 'Business name is required for suppliers' });
  }
});

const authLogin = z.object({ email, password: z.string().min(1).max(128), role: z.enum(['admin', 'customer', 'supplier']).optional() });
const profileUpdate = z.object({
  name: text(120).min(2).optional(),
  email: email.optional(),
  phone: optionalText(30),
  address: optionalText(),
  companyName: optionalText(160),
  password: password.optional(),
  currentPassword: z.string().min(1).max(128).optional(),
}).superRefine((value, context) => {
  if ((value.email !== undefined || value.password !== undefined) && !value.currentPassword) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['currentPassword'], message: 'Current password is required to change email or password' });
  }
});

const categoryFields = {
  name: text(120).min(1),
  description: optionalText(1000),
  imageUrl,
  isActive: z.boolean().optional(),
};
const categoryCreate = z.object(categoryFields).required({ name: true });
const categoryUpdate = z.object(categoryFields).partial();

const productFields = {
  name: text(160).min(1),
  sku: text(64).min(1),
  description: optionalText(2000),
  category: objectId,
  supplier: objectId.nullable().optional(),
  brand: z.enum(['NK Gold', 'Action Flame']),
  unit: text(30).optional(),
  costPrice: nonNegative,
  sellingPrice: nonNegative,
  stock: nonNegative.int().optional(),
  minStock: nonNegative.int().optional(),
  minOrderQuantity: positiveInt.optional(),
  availabilityStatus: z.enum(['in-stock', 'pre-order']).optional(),
  imageUrl,
  isActive: z.boolean().optional(),
};
const productCreate = z.object(productFields).required({ name: true, sku: true, category: true, brand: true, costPrice: true, sellingPrice: true });
const productUpdate = z.object(productFields).partial();

const personCreate = z.object({
  name: text(120).min(2),
  email,
  password,
  phone: optionalText(30),
  address: optionalText(),
  companyName: optionalText(160),
});
const supplierCreate = personCreate.extend({ companyName: text(160).min(1) });
const personUpdate = personCreate.partial().extend({
  isActive: z.boolean().optional(),
  active: z.boolean().optional(),
});

const stockUpdate = z.object({
  productId: objectId.optional(),
  product: objectId.optional(),
  type: z.enum(['add', 'remove', 'set', 'purchase', 'sale', 'adjustment', 'return']),
  quantity: nonNegative.int().optional(),
  delta: z.coerce.number().int().optional(),
  reason: optionalText(120),
  notes: optionalText(500),
  note: optionalText(500),
  reference: optionalText(100),
}).superRefine((value, context) => {
  if (!value.productId && !value.product) context.addIssue({ code: z.ZodIssueCode.custom, path: ['productId'], message: 'A product is required' });
  if (['set', 'add', 'remove', 'purchase', 'sale', 'return'].includes(value.type) && value.quantity === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: 'Quantity is required' });
  }
  if (value.type === 'adjustment' && value.delta === undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ['delta'], message: 'Adjustment delta is required' });
});

const orderItem = z.object({
  product: objectId.optional(),
  productId: objectId.optional(),
  quantity: positiveInt.max(1000),
}).refine((value) => value.product || value.productId, 'A product is required');
const orderCreate = z.object({
  customer: objectId.optional(),
  customerId: objectId.optional(),
  items: z.array(orderItem).min(1).max(50),
  paymentMethod: z.enum(['cod', 'online']).optional(),
  shippingAddress: z.union([text(500), z.object({ street: optionalText(300), city: optionalText(100), country: optionalText(100) })]).optional(),
  deliveryAddress: z.union([text(500), z.object({ street: optionalText(300), city: optionalText(100), country: optionalText(100) })]).optional(),
  discount: nonNegative.optional(),
  tax: nonNegative.optional(),
  notes: optionalText(1000),
});
const orderStatus = z.object({ status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']) });

const paymentCreate = z.object({
  order: objectId,
  amount: positiveInt.or(z.coerce.number().positive()),
  method: z.enum(['cash', 'card', 'bank_transfer', 'esewa', 'khalti', 'other']),
  transactionId: optionalText(200),
});
const paymentConfirm = z.object({
  method: z.literal('online').optional(),
  transactionId: optionalText(200),
  simulateFailure: z.boolean().optional(),
  status: z.enum(['pending', 'failed', 'paid']).optional(),
});
const paymentUpdate = z.object({ status: z.enum(['pending', 'completed', 'paid', 'failed', 'refunded']) });

const deliveryCreate = z.object({
  order: objectId,
  recipientName: optionalText(120),
  phone: optionalText(30),
  address: optionalText(500),
  city: optionalText(100),
  trackingNumber: optionalText(100),
  estimatedDelivery: z.coerce.date().optional(),
  notes: optionalText(1000),
});
const deliveryUpdate = z.object({
  recipientName: optionalText(120),
  phone: optionalText(30),
  address: optionalText(500),
  city: optionalText(100),
  trackingNumber: optionalText(100),
  status: z.enum(['pending', 'packed', 'in_transit', 'delivered', 'failed', 'returned']).optional(),
  estimatedDelivery: z.coerce.date().nullable().optional(),
  notes: optionalText(1000),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required');

const feedbackCreate = z.object({
  order: objectId.optional(),
  orderId: objectId.optional(),
  rating: z.coerce.number().int().min(1).max(5),
  priceRating: z.coerce.number().int().min(1).max(5).optional(),
  deliveryTimeRating: z.coerce.number().int().min(1).max(5).optional(),
  comment: optionalText(2000),
}).refine((value) => value.order || value.orderId, 'A delivered order is required');
const feedbackUpdate = z.object({
  rating: z.coerce.number().int().min(1).max(5).optional(),
  comment: optionalText(2000),
  status: z.enum(['pending', 'published', 'rejected', 'visible', 'hidden']).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one feedback field is required');
const settingsUpdate = z.object({
  companyName: text(160).min(1).optional(),
  phone: optionalText(30),
  address: optionalText(500),
  currency: z.literal('NPR').optional(),
  brands: optionalText(200),
  businessHours: optionalText(200),
  notifications: z.object({
    lowStock: z.boolean().optional(),
    newOrders: z.boolean().optional(),
    payments: z.boolean().optional(),
  }).partial().optional(),
});
const purchaseOrderCreate = z.object({
  supplier: objectId,
  product: objectId,
  quantity: positiveInt,
  unitCost: nonNegative.optional(),
  notes: optionalText(1000),
});
const purchaseOrderStatus = z.object({ status: z.enum(['accepted', 'delivered', 'cancelled']) });

module.exports = {
  authRegister,
  authLogin,
  profileUpdate,
  categoryCreate,
  categoryUpdate,
  productCreate,
  productUpdate,
  personCreate,
  supplierCreate,
  personUpdate,
  stockUpdate,
  orderCreate,
  orderStatus,
  paymentCreate,
  paymentConfirm,
  paymentUpdate,
  deliveryCreate,
  deliveryUpdate,
  feedbackCreate,
  feedbackUpdate,
  settingsUpdate,
  purchaseOrderCreate,
  purchaseOrderStatus,
};
