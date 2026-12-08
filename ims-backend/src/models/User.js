const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const addressSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 60, default: 'Home' },
  contactName: { type: String, trim: true, maxlength: 120, default: '' },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  street: { type: String, trim: true, maxlength: 300, required: true },
  city: { type: String, trim: true, maxlength: 100, default: 'Pokhara' },
  province: { type: String, trim: true, maxlength: 100, default: '' },
  country: { type: String, trim: true, maxlength: 100, default: 'Nepal' },
  isDefault: { type: Boolean, default: false },
});

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  googleId: { type: String, unique: true, sparse: true, select: false },
  firebaseUid: { type: String, unique: true, sparse: true, select: false },
  password: { type: String, required: true, minlength: 8, select: false },
  passwordChangedAt: { type: Date, default: null },
  tokenVersion: { type: Number, default: 0 },
  role: { type: String, enum: ['admin', 'customer'], default: 'customer', index: true },
  phone: { type: String, trim: true, maxlength: 30, default: '' },
  phoneVerified: { type: Boolean, default: false },
  phoneVerifiedAt: { type: Date, default: null },
  emailVerified: { type: Boolean, default: false },
  emailVerifiedAt: { type: Date, default: null },
  address: { type: String, trim: true, maxlength: 500, default: '' },
  addresses: { type: [addressSchema], default: [] },
  wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  recentlyViewed: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  currencyPreference: { type: String, enum: ['NPR', 'INR', 'USD'], default: 'NPR' },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) {
    this.password = await bcrypt.hash(this.password, 12);
    if (!this.isNew) {
      this.passwordChangedAt = new Date();
      this.tokenVersion = (this.tokenVersion || 0) + 1;
    }
  }
});

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.password);
};

userSchema.set('toJSON', {
  transform(_doc, ret) {
    delete ret.password;
    delete ret.googleId;
    delete ret.firebaseUid;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('User', userSchema);
