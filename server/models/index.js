import mongoose from 'mongoose';
import { VEHICLE_TYPES } from '../utils/constants.js';

const { Schema, model } = mongoose;
const id = (ref, extra = {}) => ({ type: Schema.Types.ObjectId, ref, index: true, ...extra });
const opts = { timestamps: true };
const vehicleType = { type: String, enum: VEHICLE_TYPES, required: true };
const hidden = { type: String, select: false };
// The ticket secret must never leave the server, even on freshly created documents.
function stripSecret(doc, ret) { delete ret.qrToken; return ret; }

export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  city: { type: String, trim: true, maxlength: 100 },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'owner', 'admin'], default: 'customer', index: true },
  profileImage: String,
  isVerified: { type: Boolean, default: false }, // email verified
  phoneVerified: { type: Boolean, default: false },
  isBlocked: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0 },
  favourites: [{ type: Schema.Types.ObjectId, ref: 'ParkingLocation' }],
  identityDocuments: [String],
}, opts));

export const Otp = model('Otp', new Schema({
  userId: id('User'),
  purpose: { type: String, enum: ['email', 'phone', 'reset'] },
  codeHash: String,
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, index: { expires: 0 } },
}));

const rate = { hourly: Number, daily: Number, overnight: Number, weekly: Number, monthly: Number };
export const ParkingLocation = model('ParkingLocation', new Schema({
  ownerId: id('User', { required: true }),
  parkingName: { type: String, required: true, trim: true },
  description: String,
  address: { type: String, required: true },
  area: String,
  landmark: String,
  city: { type: String, required: true, index: true },
  pincode: { type: String, required: true },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  geo: { type: { type: String, enum: ['Point'], default: 'Point' }, coordinates: [Number] },
  images: [String],
  documents: { type: [String], select: false },
  facilities: [String],
  vehicleTypes: [{ type: String, enum: VEHICLE_TYPES }],
  openingTime: { type: String, default: '00:00' },
  closingTime: { type: String, default: '23:59' },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected', 'suspended'], default: 'pending', index: true },
  rejectionReason: String,
  isActive: { type: Boolean, default: true },
  rating: { type: Number, default: 0 },
  reviewCount: { type: Number, default: 0 },
  pricing: {
    rates: { two_wheeler: rate, four_wheeler: rate, suv: rate, commercial: rate },
    freeMinutes: { type: Number, default: 15 },
    weekendMultiplier: { type: Number, default: 1 },
    holidayMultiplier: { type: Number, default: 1 },
    holidays: [String], // YYYY-MM-DD
    events: [{ name: String, from: Date, to: Date, multiplier: Number }],
    peakHours: [{ _id: false, start: Number, end: Number, multiplier: Number }],
    demand: { enabled: Boolean, threshold: { type: Number, default: 80 }, multiplier: { type: Number, default: 1.2 } },
    extraTimeMultiplier: { type: Number, default: 1.5 },
    cancellation: { fullRefundHours: { type: Number, default: 2 }, partialRefundPercent: { type: Number, default: 50 } },
  },
}, opts).index({ geo: '2dsphere' }).pre('validate', function setGeo() {
  if (this.latitude != null && this.longitude != null) this.geo = { type: 'Point', coordinates: [this.longitude, this.latitude] };
}));

export const ParkingSlot = model('ParkingSlot', new Schema({
  parkingLocationId: id('ParkingLocation', { required: true }),
  slotNumber: { type: String, required: true },
  vehicleType,
  slotStatus: { type: String, enum: ['available', 'occupied', 'reserved', 'disabled'], default: 'available' },
  floorNumber: { type: Number, default: 0 },
}, opts).index({ parkingLocationId: 1, slotNumber: 1 }, { unique: true }));

// One document per slot per 15-minute window. The unique index makes double booking impossible,
// even with concurrent requests and without a replica set.
export const SlotLock = model('SlotLock', new Schema({
  slotId: id('ParkingSlot'),
  bucket: Number,
  bookingId: id('Booking'),
  expireAt: { type: Date, index: { expires: 0 } },
}).index({ slotId: 1, bucket: 1 }, { unique: true }));

export const Vehicle = model('Vehicle', new Schema({
  userId: id('User', { required: true }),
  vehicleNumber: { type: String, required: true, uppercase: true, trim: true },
  vehicleType,
  vehicleName: String,
  vehicleColor: String,
}, opts).index({ userId: 1, vehicleNumber: 1 }, { unique: true }));

export const Booking = model('Booking', new Schema({
  bookingId: { type: String, unique: true },
  userId: id('User'), // empty for walk-in customers
  ownerId: id('User'),
  parkingLocationId: id('ParkingLocation'),
  parkingSlotId: id('ParkingSlot'),
  vehicleId: id('Vehicle'),
  vehicleNumber: String,
  vehicleType: String,
  customerName: String,
  customerPhone: String,
  walkIn: Boolean,
  entryDateTime: Date,
  expectedExitDateTime: Date,
  actualEntryTime: Date,
  actualExitTime: Date,
  totalDuration: Number, // minutes
  baseAmount: Number,
  discount: { type: Number, default: 0 },
  couponCode: String,
  subscriptionId: id('Subscription'),
  extraCharges: { type: Number, default: 0 },
  finalAmount: Number,
  bookingStatus: {
    type: String,
    enum: ['pending_payment', 'confirmed', 'active', 'payment_due', 'completed', 'cancelled', 'expired'],
    default: 'pending_payment', index: true,
  },
  holdExpiresAt: Date,
  cancelledAt: Date,
  reminderSent: Boolean,
  qrToken: hidden,
  qrCode: String,
}, { ...opts, toJSON: { transform: stripSecret }, toObject: { transform: stripSecret } }));

export const Payment = model('Payment', new Schema({
  bookingId: id('Booking'),
  subscriptionId: id('Subscription'),
  userId: id('User'),
  ownerId: id('User'),
  parkingLocationId: id('ParkingLocation'),
  purpose: { type: String, enum: ['booking', 'extra', 'subscription'], default: 'booking' },
  amount: Number,
  commission: { type: Number, default: 0 },
  refundAmount: { type: Number, default: 0 },
  paymentMethod: String,
  transactionId: String,
  razorpayOrderId: { type: String, index: true },
  paymentStatus: { type: String, enum: ['created', 'success', 'failed'], default: 'created' },
  refundStatus: { type: String, enum: ['none', 'pending', 'processed', 'failed'], default: 'none' },
}, opts));

export const Review = model('Review', new Schema({
  userId: id('User'),
  parkingLocationId: id('ParkingLocation'),
  bookingId: id('Booking', { unique: true }),
  rating: { type: Number, min: 1, max: 5, required: true },
  comment: String,
}, opts));

export const Subscription = model('Subscription', new Schema({
  userId: id('User'),
  parkingLocationId: id('ParkingLocation'),
  vehicleType,
  subscriptionType: { type: String, enum: ['weekly', 'monthly'] },
  startDate: Date,
  endDate: Date,
  amount: Number,
  subscriptionStatus: { type: String, enum: ['pending', 'active', 'expired'], default: 'pending' },
}, opts));

export const Notification = model('Notification', new Schema({
  userId: id('User'),
  title: String,
  message: String,
  notificationType: { type: String, default: 'info' },
  isRead: { type: Boolean, default: false },
}, opts));

export const Staff = model('Staff', new Schema({
  ownerId: id('User', { required: true }),
  parkingLocationId: id('ParkingLocation', { required: true }),
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  phone: String,
  password: { type: String, required: true, select: false },
  permissions: [{ type: String, enum: ['scan', 'walkin', 'bookings'] }],
  isActive: { type: Boolean, default: true },
  activity: [{ _id: false, action: String, bookingId: String, at: { type: Date, default: Date.now } }],
}, opts));

export const Complaint = model('Complaint', new Schema({
  userId: id('User'),
  bookingId: id('Booking'),
  contactName: String,
  contactEmail: String,
  subject: { type: String, required: true },
  description: { type: String, required: true },
  complaintStatus: { type: String, enum: ['open', 'in_progress', 'resolved'], default: 'open' },
  adminResponse: String,
}, opts));

export const Coupon = model('Coupon', new Schema({
  couponCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
  ownerId: id('User'), // empty = platform-wide
  parkingLocationId: id('ParkingLocation'),
  discountType: { type: String, enum: ['percent', 'flat'], required: true },
  discountValue: { type: Number, required: true, min: 1 },
  minimumAmount: { type: Number, default: 0 },
  expiryDate: Date,
  usageLimit: { type: Number, default: 100 },
  usedCount: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, opts));

export const Payout = model('Payout', new Schema({
  ownerId: id('User'),
  amount: Number,
  reference: String,
}, opts));

export const Setting = model('Setting', new Schema({
  key: { type: String, unique: true, default: 'platform' },
  commissionPercent: { type: Number, default: 10, min: 0, max: 50 },
  supportEmail: { type: String, default: 'support@parknpay.in' },
  supportPhone: { type: String, default: '+91 90000 00000' },
}));
export const getSettings = () => Setting.findOneAndUpdate({ key: 'platform' }, {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
