const { z } = require('zod');

const email = z.string().trim().email().max(254);
const password = z.string().min(8).max(128);
const text = (max = 500) => z.string().trim().max(max);
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID');
const positiveInt = z.coerce.number().int().min(1);
const nonNegative = z.coerce.number().min(0);
const optionalText = (max = 500) => text(max).optional();
const imageUrl = optionalText(1000).refine(
  (value) => value === undefined || value === '' || value.startsWith('/uploads/') || value.startsWith('/demo-images/') || value.startsWith('https://'),
  'Image URL must use /uploads/, /demo-images/, or https://',
);
const productSpec = z.object({ key: text(80).min(1), value: text(240).min(1) }).strict();
const structuredSpecs = z.object({
  material: text(120).optional(),
  capacityLitres: nonNegative.optional(),
  dimensionsCm: text(120).optional(),
  weightKg: nonNegative.optional(),
  thickness: text(80).optional(),
  compatibility: z.object({ gas: z.boolean().optional(), induction: z.boolean().optional() }).strict().optional(),
  packContents: z.array(text(120).min(1)).max(30).optional(),
  originCountry: text(80).optional(),
}).strict();
const variantAttributes = z.object({
  size: text(80).optional(),
  capacity: text(80).optional(),
  colour: text(80).optional(),
  finish: text(80).optional(),
  burners: positiveInt.optional(),
}).strict();
const variant = z.object({
  _id: objectId.optional(),
  sku: text(64).min(1),
  label: text(120).min(1),
  attributes: variantAttributes.optional(),
  price: nonNegative,
  costPrice: nonNegative,
  stock: nonNegative.int().optional(),
  lowStockLevel: nonNegative.int().optional(),
  barcode: text(100).optional(),
  image: imageUrl,
  isActive: z.boolean().optional(),
}).strict();
const productSpecs = z.union([structuredSpecs, z.array(productSpec).max(40)]);

const authRegister = z.object({
  name: text(120).min(2),
  email,
  password,
  phone: text(30).min(7).optional(),
  adminInviteToken: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/).optional(),
}).strict().superRefine((value, context) => {
  if (value.adminInviteToken && !value.phone) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['phone'], message: 'A phone number is required to complete an administrator invitation' });
  }
});
const adminAccessRequestCreate = z.object({
  reason: text(1000).min(10),
}).strict();
const adminInvitationCreate = z.object({
  email,
  accessLevel: z.enum(['admin', 'superAdmin']).default('admin'),
}).strict();
const adminInvitationLookup = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/),
}).strict();
const adminAccessLevelUpdate = z.object({
  accessLevel: z.enum(['admin', 'superAdmin']),
}).strict();
const adminAccessReview = z.object({
  action: z.enum(['approve', 'reject']),
  reviewNote: optionalText(1000),
}).strict();

const authLogin = z.object({ email, password: z.string().min(1).max(128) }).strict();
const authPhoneCheck = z.object({
  phone: text(30).refine((value) => {
    const compact = value.replace(/[\s()-]/g, '');
    return /^9\d{9}$/.test(compact)
      || /^977\d{10}$/.test(compact)
      || /^\+[1-9]\d{7,14}$/.test(compact);
  }, 'Enter a valid phone number'),
}).strict();
const authPasswordResetCheck = z.object({
  email,
  role: z.enum(['customer', 'admin']),
}).strict();
const authPhoneVerify = z.object({ firebaseIdToken: z.string().min(1).max(8192) }).strict();
const authAdminPhoneLogin = z.object({ firebaseIdToken: z.string().min(1).max(8192) }).strict();
const authEmailVerify = z.object({ firebaseIdToken: z.string().min(1).max(8192) }).strict();
const authFirebaseLogin = z.object({
  firebaseIdToken: z.string().min(1).max(8192),
  password,
  role: z.enum(['customer', 'admin']).optional(),
}).strict();
const profileUpdate = z.object({
  name: text(120).min(2).optional(),
  email: email.optional(),
  phone: optionalText(30),
  address: optionalText(),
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
  brand: z.enum(['NK Gold', 'Action Flame']),
  unit: z.enum(['pcs', 'set', 'kg', 'dozen']).optional(),
  shortDescription: optionalText(300),
  highlights: z.array(text(160).min(1)).max(20).optional(),
  specs: productSpecs.optional(),
  warrantyMonths: nonNegative.int().optional(),
  careInstructions: optionalText(1000),
  returnPolicyNote: optionalText(500),
  deliveryNote: optionalText(500),
  vatIncluded: z.boolean().optional(),
  status: z.enum(['active', 'draft']).optional(),
  costPrice: nonNegative.optional(),
  sellingPrice: nonNegative.optional(),
  stock: nonNegative.int().optional(),
  minStock: nonNegative.int().optional(),
  availabilityStatus: z.enum(['in-stock', 'pre-order']).optional(),
  imageUrl,
  images: z.array(imageUrl).max(5).optional(),
  variants: z.array(variant).max(30).optional().refine((variants) => {
    if (!variants) return true;
    const skus = variants.map((item) => item.sku.trim().toUpperCase());
    return new Set(skus).size === skus.length;
  }, 'Variant SKUs must be unique'),
  tags: z.array(text(40).min(1)).max(20).optional(),
  isFeatured: z.boolean().optional(),
  isNewArrival: z.boolean().optional(),
  featured: z.boolean().optional(),
  isNew: z.boolean().optional(),
  originCountry: text(80).optional(),
  isActive: z.boolean().optional(),
};
const productCreate = z.object(productFields).strict().required({ name: true, sku: true, category: true, brand: true }).superRefine((value, context) => {
  if (!value.variants?.length && (value.costPrice === undefined || value.sellingPrice === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['variants'], message: 'A product without variants requires cost and selling prices' });
  }
});
const productUpdate = z.object(productFields).strict().partial();

const personFields = {
  name: text(120).min(2),
  email,
  password,
  phone: optionalText(30),
  address: optionalText(),
};
const personCreate = z.object(personFields).strict();
const personUpdate = z.object(personFields).partial().extend({
  isActive: z.boolean().optional(),
  active: z.boolean().optional(),
});

const stockUpdate = z.object({
  productId: objectId.optional(),
  product: objectId.optional(),
  variantId: objectId.optional(),
  type: z.enum(['add', 'remove', 'set', 'purchase', 'sale', 'adjustment', 'return']),
  quantity: nonNegative.int().optional(),
  delta: z.coerce.number().int().optional(),
  reason: optionalText(120),
  notes: optionalText(500),
  note: optionalText(500),
  reference: optionalText(100),
  unitCost: nonNegative.optional(),
}).superRefine((value, context) => {
  if (!value.productId && !value.product) context.addIssue({ code: z.ZodIssueCode.custom, path: ['productId'], message: 'A product is required' });
  if (['set', 'add', 'remove', 'purchase', 'sale', 'return'].includes(value.type) && value.quantity === undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: 'Quantity is required' });
  }
  if (value.type === 'adjustment' && value.delta === undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ['delta'], message: 'Adjustment delta is required' });
  if (value.unitCost !== undefined && value.type !== 'purchase') context.addIssue({ code: z.ZodIssueCode.custom, path: ['unitCost'], message: 'Unit cost is only valid for purchases' });
});

const orderItem = z.object({
  product: objectId.optional(),
  productId: objectId.optional(),
  variantId: objectId.optional(),
  quantity: positiveInt.max(50),
}).strict().refine((value) => value.product || value.productId, 'A product is required');
const orderCreate = z.object({
  customer: objectId.optional(),
  customerId: objectId.optional(),
  items: z.array(orderItem).min(1).max(50),
  paymentMethod: z.enum(['cod', 'online']).optional(),
  shippingAddress: z.union([text(500), z.object({ street: optionalText(300), province: optionalText(100), district: optionalText(100), city: optionalText(100), ward: optionalText(20), landmark: optionalText(200), country: optionalText(100) })]).optional(),
  deliveryAddress: z.union([text(500), z.object({ street: optionalText(300), province: optionalText(100), district: optionalText(100), city: optionalText(100), ward: optionalText(20), landmark: optionalText(200), country: optionalText(100) })]).optional(),
  discount: nonNegative.optional(),
  tax: nonNegative.optional(),
  notes: optionalText(1000),
}).strict();
const orderStatus = z.object({ status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']) });

const paymentCreate = z.object({
  order: objectId,
  amount: positiveInt.or(z.coerce.number().positive()),
  method: z.enum(['cash', 'card', 'bank_transfer', 'esewa', 'khalti', 'other']),
  transactionId: optionalText(120),
});
const paymentConfirm = z.object({
  method: z.literal('online').optional(),
  transactionId: optionalText(120),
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
const legalDocument = z.object({
  intro: text(1000).min(1),
  sections: z.array(z.object({
    heading: text(120).min(1),
    body: text(6000).min(1),
  }).strict()).min(1).max(30),
}).strict();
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
  currencyRates: z.object({
    INR: z.coerce.number().positive().max(1000),
    USD: z.coerce.number().positive().max(1000),
  }).optional(),
  advertisedProducts: z.array(objectId).optional(),
  advertisedProduct: objectId.nullable().optional(),
  sponsoredAds: z.array(z.object({
    title: text(140).min(1),
    description: optionalText(300),
    imageUrl: imageUrl.refine((value) => Boolean(value), 'A sponsored image is required'),
    linkUrl: optionalText(1000).refine((value) => {
      if (!value) return true;
      try {
        const destination = new URL(value, 'https://store.invalid');
        return value.startsWith('/')
          ? destination.origin === 'https://store.invalid'
          : /^https:\/\//i.test(value) && destination.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Destination must be a site path or an HTTPS URL'),
  }).strict()).max(8).optional(),
  legalDocuments: z.object({
    privacyPolicy: legalDocument.optional(),
    termsAndConditions: legalDocument.optional(),
  }).strict().refine((documents) => Object.keys(documents).length > 0, 'At least one legal document is required').optional(),
});

const currencyPreference = z.object({ currencyPreference: z.enum(['NPR', 'INR', 'USD']) }).strict();
const wishlistProduct = z.object({ productId: objectId }).strict();
const addressCreate = z.object({
  label: text(60).optional(),
  contactName: optionalText(120),
  phone: optionalText(30),
  street: text(300).min(1),
  city: text(100).optional(),
  province: optionalText(100),
  country: text(100).optional(),
  isDefault: z.boolean().optional(),
}).strict();
const addressUpdate = addressCreate.partial().refine((value) => Object.keys(value).length > 0, 'At least one address field is required');
const messageImage = optionalText(1000).refine((value) => {
  if (value === undefined || value.startsWith('/uploads/')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && (url.hostname === 'public.blob.vercel-storage.com' || url.hostname.endsWith('.public.blob.vercel-storage.com'));
  } catch {
    return false;
  }
}, 'Message photos must use an uploaded store image');
const messageCreate = z.object({
  body: text(2000).min(1),
  productId: objectId.optional(),
  imageUrl: messageImage,
}).strict();
const returnCreate = z.object({
  order: objectId,
  product: objectId,
  variantId: objectId.optional(),
  quantity: positiveInt.max(50),
  reason: text(1000).min(1),
}).strict();
const returnUpdate = z.object({
  status: z.enum(['approved', 'rejected', 'refunded']),
  adminNote: optionalText(1000),
}).strict();
const productRequestCreate = z.object({
  name: text(160).min(1),
  description: optionalText(1000),
  quantity: positiveInt.max(10000),
  targetPrice: nonNegative.optional(),
}).strict();
const productRequestUpdate = z.object({
  status: z.enum(['reviewing', 'fulfilled', 'rejected']),
  adminNote: optionalText(1000),
}).strict();
const campaignFields = {
  title: text(140).min(1),
  bannerImage: imageUrl,
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  percentDiscount: z.coerce.number().min(0).max(100).nullable().optional(),
  products: z.array(objectId).min(1).max(200),
  isActive: z.boolean().optional(),
};
const campaignCreate = z.object(campaignFields).strict().superRefine((value, context) => {
  if (value.startsAt >= value.endsAt) context.addIssue({ code: z.ZodIssueCode.custom, path: ['endsAt'], message: 'End date must be after start date' });
});
const campaignUpdate = z.object(campaignFields).partial().strict().superRefine((value, context) => {
  if (value.startsAt && value.endsAt && value.startsAt >= value.endsAt) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['endsAt'], message: 'End date must be after start date' });
  }
});
const orderTracking = z.object({
  orderNumber: text(80).min(1),
  phoneOrEmail: text(254).min(3),
}).strict();
module.exports = {
  authRegister,
  adminAccessRequestCreate,
  adminInvitationCreate,
  adminInvitationLookup,
  adminAccessLevelUpdate,
  adminAccessReview,
  authLogin,
  authPhoneCheck,
  authPasswordResetCheck,
  authPhoneVerify,
  authAdminPhoneLogin,
  authEmailVerify,
  authFirebaseLogin,
  profileUpdate,
  categoryCreate,
  categoryUpdate,
  productCreate,
  productUpdate,
  personCreate,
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
  currencyPreference,
  wishlistProduct,
  addressCreate,
  addressUpdate,
  messageCreate,
  returnCreate,
  returnUpdate,
  productRequestCreate,
  productRequestUpdate,
  campaignCreate,
  campaignUpdate,
  orderTracking,
};
