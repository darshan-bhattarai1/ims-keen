const mongoose = require('mongoose');

const variantAttributesSchema = new mongoose.Schema({
  size: { type: String, trim: true, maxlength: 80, default: '' },
  capacity: { type: String, trim: true, maxlength: 80, default: '' },
  colour: { type: String, trim: true, maxlength: 80, default: '' },
  finish: { type: String, trim: true, maxlength: 80, default: '' },
  burners: { type: Number, min: 1, default: undefined },
}, { _id: false });

const variantSchema = new mongoose.Schema({
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 64 },
  label: { type: String, required: true, trim: true, maxlength: 120 },
  attributes: { type: variantAttributesSchema, default: () => ({}) },
  price: { type: Number, required: true, min: 0 },
  costPrice: { type: Number, required: true, min: 0 },
  stock: { type: Number, default: 0, min: 0 },
  lowStockLevel: { type: Number, default: 0, min: 0 },
  barcode: { type: String, trim: true, maxlength: 100, default: '' },
  image: { type: String, trim: true, default: '' },
  isActive: { type: Boolean, default: true },
});

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160, index: true },
  sku: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 64 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
  brand: { type: String, enum: ['NK Gold', 'Action Flame'], required: true, index: true },
  unit: { type: String, enum: ['pcs', 'set', 'kg', 'dozen'], default: 'pcs' },
  shortDescription: { type: String, trim: true, maxlength: 300, default: '' },
  highlights: { type: [{ type: String, trim: true, maxlength: 160 }], default: [] },
  specs: { type: mongoose.Schema.Types.Mixed, default: [] },
  warrantyMonths: { type: Number, min: 0, default: 0 },
  careInstructions: { type: String, trim: true, maxlength: 1000, default: '' },
  returnPolicyNote: { type: String, trim: true, maxlength: 500, default: '' },
  deliveryNote: { type: String, trim: true, maxlength: 500, default: '' },
  vatIncluded: { type: Boolean, default: false },
  status: { type: String, enum: ['active', 'draft'], default: 'active', index: true },
  costPrice: { type: Number, default: 0, min: 0 },
  sellingPrice: { type: Number, default: 0, min: 0 },
  stock: { type: Number, default: 0, min: 0 },
  minStock: { type: Number, default: 0, min: 0 },
  availabilityStatus: { type: String, enum: ['in-stock', 'pre-order'], default: 'in-stock', index: true },
  imageUrl: { type: String, trim: true, default: '' },
  images: { type: [String], default: [], validate: [(images) => images.length <= 5, 'At most five product images are allowed'] },
  variants: { type: [variantSchema], default: [] },
  tags: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
  isFeatured: { type: Boolean, default: false, index: true },
  isNewArrival: { type: Boolean, default: false, index: true },
  featured: { type: Boolean, default: false, index: true },
  originCountry: { type: String, trim: true, maxlength: 80, default: 'Nepal' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

productSchema.index({ name: 'text', sku: 'text', description: 'text' });
productSchema.index({ 'variants.sku': 1 }, { unique: true, sparse: true, name: 'unique_variant_sku' });
productSchema.pre('validate', async function validateVariantSkus() {
  const skus = this.variants.map((variant) => variant.sku.trim().toUpperCase());
  if (new Set(skus).size !== skus.length) {
    this.invalidate('variants', 'Variant SKUs must be unique within a product');
    return;
  }
  if (!skus.length) return;
  const duplicate = await this.constructor.exists({
    _id: { $ne: this._id },
    $or: [{ sku: { $in: skus } }, { 'variants.sku': { $in: skus } }],
  });
  if (duplicate) this.invalidate('variants', 'Variant SKUs must be unique across products');
});

module.exports = mongoose.model('Product', productSchema);
