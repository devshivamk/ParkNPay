import QRCode from 'qrcode';
import mongoose from 'mongoose';
import { Booking, ParkingSlot, ParkingLocation, Vehicle, Coupon, Subscription, Payment, Staff, User, getSettings } from '../models/index.js';
import { quote, extraCharge, isOpen, rateFor } from '../services/pricing.js';
import { lockSlot, release, occupancyPercent, sweep } from '../services/booking.js';
import { issueRefund } from '../services/payment.js';
import { emitAvailability } from '../services/socket.js';
import { notify } from '../services/notify.js';
import { fail, wrap, money, code, token, str, rx } from '../utils/helpers.js';
import { HOLD_MINUTES, BUCKET_MS } from '../utils/constants.js';

const populate = [{ path: 'parkingLocationId' }, { path: 'parkingSlotId', select: 'slotNumber floorNumber' }];

export async function couponDiscount(couponCode, location, amount) {
  const c = await Coupon.findOne({ couponCode: String(couponCode).toUpperCase(), isActive: true });
  if (!c || (c.expiryDate && c.expiryDate < new Date()) || c.usedCount >= c.usageLimit) fail(400, 'This coupon is not valid');
  if (c.ownerId && String(c.ownerId) !== String(location.ownerId)) fail(400, 'This coupon does not apply to this parking');
  if (c.parkingLocationId && String(c.parkingLocationId) !== String(location._id)) fail(400, 'This coupon does not apply to this parking');
  if (amount < c.minimumAmount) fail(400, `Minimum amount for this coupon is ₹${c.minimumAmount}`);
  // Online payments need at least ₹1.
  return money(Math.min(c.discountType === 'percent' ? (amount * c.discountValue) / 100 : c.discountValue, amount - 1));
}

async function withQr(booking) {
  booking.qrToken = token(12);
  booking.qrCode = await QRCode.toDataURL(`PNP|${booking.bookingId}|${booking.qrToken}`, { margin: 1, width: 360 });
  await booking.save();
}

export const create = wrap(async (req, res) => {
  const { parkingSlotId, vehicleId, entryDateTime: entry, expectedExitDateTime: exit, couponCode } = req.body;
  if (+entry < Date.now() - BUCKET_MS) fail(400, 'Entry time is in the past');
  if (exit - entry < BUCKET_MS) fail(400, 'Minimum booking is 15 minutes');
  if (exit - entry > 31 * 86400000 || entry - Date.now() > 90 * 86400000) fail(400, 'Booking window is too long or too far ahead');
  const [slot, vehicle] = await Promise.all([ParkingSlot.findById(parkingSlotId), Vehicle.findOne({ _id: vehicleId, userId: req.user._id })]);
  if (!slot || slot.slotStatus === 'disabled' || slot.slotStatus === 'reserved') fail(400, 'That slot is not available');
  if (!vehicle) fail(400, 'Choose one of your vehicles');
  if (vehicle.vehicleType !== slot.vehicleType) fail(400, 'This slot is for a different vehicle category');
  const location = await ParkingLocation.findOne({ _id: slot.parkingLocationId, approvalStatus: 'approved', isActive: true });
  if (!location) fail(404, 'Parking is not accepting bookings');
  if (!isOpen(location, entry, exit)) fail(400, `Parking is open ${location.openingTime} to ${location.closingTime}`);
  if (await Booking.exists({ vehicleId, bookingStatus: { $in: ['confirmed', 'active'] }, entryDateTime: { $lt: exit }, expectedExitDateTime: { $gt: entry } })) fail(409, 'This vehicle already has a booking at that time');

  const q = quote(location, slot.vehicleType, entry, exit, await occupancyPercent(location, entry, exit));
  const pass = await Subscription.findOne({ userId: req.user._id, parkingLocationId: location._id, vehicleType: slot.vehicleType, subscriptionStatus: 'active', startDate: { $lte: entry }, endDate: { $gte: exit } });
  const passInUse = pass && await Booking.exists({ subscriptionId: pass._id, bookingStatus: { $in: ['confirmed', 'active'] }, entryDateTime: { $lt: exit }, expectedExitDateTime: { $gt: entry } });
  const usePass = pass && !passInUse;
  const discount = !usePass && couponCode && q.amount > 1 ? await couponDiscount(couponCode, location, q.amount) : 0;
  const finalAmount = usePass ? 0 : money(q.amount - discount);
  const free = finalAmount === 0;

  const _id = new mongoose.Types.ObjectId();
  const holdExpiresAt = free ? undefined : new Date(Date.now() + HOLD_MINUTES * 60000);
  await lockSlot(slot._id, _id, entry, exit, holdExpiresAt);
  let booking;
  try {
    booking = await Booking.create({
      _id, bookingId: code('PNP'), userId: req.user._id, ownerId: location.ownerId, parkingLocationId: location._id,
      parkingSlotId: slot._id, vehicleId, vehicleNumber: vehicle.vehicleNumber, vehicleType: slot.vehicleType,
      customerName: req.user.name, customerPhone: req.user.phone, entryDateTime: entry, expectedExitDateTime: exit,
      totalDuration: q.minutes, baseAmount: q.amount, discount, couponCode: discount ? couponCode.toUpperCase() : undefined,
      subscriptionId: usePass ? pass._id : undefined, finalAmount, holdExpiresAt,
      bookingStatus: free ? 'confirmed' : 'pending_payment',
    });
    await withQr(booking);
  } catch (e) { await release({ _id, parkingLocationId: location._id }); throw e; }
  emitAvailability(location._id);
  if (free) await notify(req.user._id, 'Booking confirmed', `${booking.bookingId} at ${location.parkingName} is confirmed.`, 'booking', { email: true });
  res.status(201).json(await booking.populate(populate));
});

export const couponPreview = wrap(async (req, res) => {
  const location = await ParkingLocation.findById(str(req.body.parkingLocationId));
  if (!location) fail(404, 'Parking not found');
  res.json({ discount: await couponDiscount(str(req.body.couponCode), location, Number(req.body.amount) || 0) });
});

async function scope(req) {
  const u = req.user;
  if (u.role === 'admin') return {};
  if (u.role === 'owner') return { ownerId: u._id };
  if (u.role === 'staff') return { parkingLocationId: u.parkingLocationId };
  return { userId: u._id };
}
const need = (req, permission) => { if (req.user.role === 'staff' && !req.user.permissions.includes(permission)) fail(403, 'Your staff account does not have this permission'); };

export const list = wrap(async (req, res) => {
  need(req, 'bookings');
  await sweep();
  const filter = await scope(req);
  const { status, q, date } = req.query;
  const groups = { upcoming: ['confirmed', 'active', 'payment_due', 'pending_payment'], completed: ['completed'], cancelled: ['cancelled', 'expired'] };
  if (str(status)) filter.bookingStatus = { $in: groups[status] || [str(status)] };
  if (str(q)) filter.$or = [{ bookingId: rx(str(q)) }, { vehicleNumber: rx(str(q)) }, { customerName: rx(str(q)) }];
  if (str(date)) {
    const d = new Date(`${str(date)}T00:00:00`);
    if (!Number.isNaN(+d)) filter.entryDateTime = { $gte: d, $lt: new Date(+d + 86400000) };
  }
  if (str(req.query.location) && req.user.role !== 'staff' && mongoose.isValidObjectId(req.query.location)) filter.parkingLocationId = str(req.query.location);
  res.json(await Booking.find(filter).sort('-createdAt').limit(300).populate(populate));
});

async function find(req, id = req.params.id) {
  if (!mongoose.isValidObjectId(id)) fail(404, 'Booking not found');
  const b = await Booking.findOne({ _id: id, ...(await scope(req)) });
  if (!b) fail(404, 'Booking not found');
  return b;
}

export const get = wrap(async (req, res) => {
  const b = await find(req);
  const payments = await Payment.find({ bookingId: b._id, paymentStatus: 'success' });
  res.json({ ...(await b.populate(populate)).toObject(), payments });
});

export const cancel = wrap(async (req, res) => {
  const b = await find(req);
  if (!['pending_payment', 'confirmed'].includes(b.bookingStatus)) fail(409, 'This booking can no longer be cancelled');
  const loc = await ParkingLocation.findById(b.parkingLocationId);
  const policy = loc.pricing?.cancellation || {};
  const hoursAhead = (b.entryDateTime - Date.now()) / 3600000;
  // The customer's refund follows the policy. A cancellation by the owner or admin is refunded in full.
  const percent = req.user.role !== 'customer' || hoursAhead >= (policy.fullRefundHours ?? 2) ? 100 : hoursAhead > 0 ? (policy.partialRefundPercent ?? 50) : 0;
  b.bookingStatus = 'cancelled';
  b.cancelledAt = new Date();
  await b.save();
  await release(b);
  let refund = 0;
  for (const p of await Payment.find({ bookingId: b._id, paymentStatus: 'success' })) {
    const amount = money(((p.amount - p.refundAmount) * percent) / 100);
    await issueRefund(p, amount);
    refund += amount;
  }
  await notify(b.userId, 'Booking cancelled', `${b.bookingId} was cancelled. Refund: ₹${refund}.`, 'booking', { email: true });
  await notify(b.ownerId, 'Booking cancelled', `${b.bookingId} was cancelled.`, 'booking');
  res.json({ refund, percent });
});

async function log(req, action, booking) {
  if (req.user.role === 'staff') await Staff.updateOne({ _id: req.user._id }, { $push: { activity: { $each: [{ action, bookingId: booking.bookingId }], $slice: -200 } } });
}

export const scan = wrap(async (req, res) => {
  need(req, 'scan');
  const raw = str(req.body.code);
  const [tag, bookingId, qr] = raw.split('|');
  const byQr = tag === 'PNP' && qr;
  // Typing the booking ID works as a manual fallback when a camera is not available.
  const b = await Booking.findOne({ bookingId: byQr ? bookingId : raw.toUpperCase(), ...(await scope(req)) }).select('+qrToken').populate(populate);
  if (!b) fail(404, 'No booking found for this ticket at your parking');
  if (byQr && b.qrToken !== qr) fail(400, 'Invalid ticket');
  if (['completed', 'cancelled', 'expired', 'pending_payment'].includes(b.bookingStatus)) fail(409, `Ticket not valid: booking is ${b.bookingStatus.replace('_', ' ')}`);
  const { qrToken, ...safe } = b.toObject();
  res.json(safe);
});

export const checkIn = wrap(async (req, res) => {
  need(req, 'scan');
  const b = await find(req);
  if (b.bookingStatus !== 'confirmed') fail(409, 'Only a confirmed booking can check in');
  const now = Date.now();
  if (now < b.entryDateTime - 30 * 60000) fail(409, 'Too early. Entry opens 30 minutes before the booked time.');
  if (now > b.expectedExitDateTime) fail(409, 'This ticket has expired');
  const slot = await ParkingSlot.findById(b.parkingSlotId);
  if (slot.slotStatus === 'occupied') fail(409, 'The slot is still occupied by another vehicle');
  if (now < b.entryDateTime) await lockSlot(slot._id, b._id, new Date(now), new Date(Math.floor(b.entryDateTime / BUCKET_MS) * BUCKET_MS));
  b.bookingStatus = 'active';
  b.actualEntryTime = new Date();
  await b.save();
  slot.slotStatus = 'occupied';
  await slot.save();
  emitAvailability(b.parkingLocationId);
  await log(req, 'check-in', b);
  await notify(b.userId, 'Vehicle checked in', `${b.vehicleNumber} entered for booking ${b.bookingId}.`, 'booking');
  res.json(await b.populate(populate));
});

export const checkOut = wrap(async (req, res) => {
  need(req, 'scan');
  const b = await find(req);
  if (b.bookingStatus !== 'active') fail(409, 'This booking is not checked in');
  const loc = await ParkingLocation.findById(b.parkingLocationId);
  b.actualExitTime = new Date();
  b.totalDuration = Math.round((b.actualExitTime - b.actualEntryTime) / 60000);
  const extra = extraCharge(loc, b, b.actualExitTime);
  b.extraCharges = extra;
  b.finalAmount = money(b.finalAmount + extra);
  b.bookingStatus = extra > 0 ? 'payment_due' : 'completed';
  await b.save();
  await ParkingSlot.updateOne({ _id: b.parkingSlotId }, { slotStatus: 'available' });
  await release(b);
  await log(req, 'check-out', b);
  await notify(b.userId, extra ? 'Extra payment due' : 'Parking completed', extra ? `₹${extra} extra-time charge for ${b.bookingId}. Pay online or at the counter.` : `Booking ${b.bookingId} is complete. Rate your experience!`, 'payment');
  res.json(await b.populate(populate));
});

async function recordCash(booking, amount, purpose) {
  const { commissionPercent } = await getSettings();
  await Payment.create({
    bookingId: booking._id, userId: booking.userId, ownerId: booking.ownerId, parkingLocationId: booking.parkingLocationId, purpose,
    amount, commission: money((amount * commissionPercent) / 100), paymentMethod: 'cash', transactionId: code('CASH'), paymentStatus: 'success',
  });
}

export const collectCash = wrap(async (req, res) => {
  need(req, 'scan');
  const b = await find(req);
  if (b.bookingStatus !== 'payment_due') fail(409, 'Nothing is due on this booking');
  await recordCash(b, b.extraCharges, 'extra');
  b.bookingStatus = 'completed';
  await b.save();
  await log(req, 'cash-collected', b);
  res.json(await b.populate(populate));
});

export const walkIn = wrap(async (req, res) => {
  need(req, 'walkin');
  const { parkingSlotId, hours, ...d } = req.body;
  const slot = await ParkingSlot.findById(parkingSlotId);
  if (!slot || slot.slotStatus !== 'available') fail(409, 'That slot is not free');
  const loc = await ParkingLocation.findById(slot.parkingLocationId);
  const allowed = req.user.role === 'owner' ? String(loc.ownerId) === String(req.user._id) : String(loc._id) === String(req.user.parkingLocationId);
  if (!allowed) fail(403, 'Not your parking');
  if (loc.approvalStatus !== 'approved') fail(409, 'This location is not approved yet');
  const entry = new Date();
  const exit = new Date(+entry + hours * 3600000);
  const q = quote(loc, slot.vehicleType, entry, exit, await occupancyPercent(loc, entry, exit));
  const amount = q.amount || rateFor(loc, slot.vehicleType).hourly;
  const _id = new mongoose.Types.ObjectId();
  await lockSlot(slot._id, _id, entry, exit);
  const b = await Booking.create({
    ...d, _id, bookingId: code('PNP'), ownerId: loc.ownerId, parkingLocationId: loc._id, parkingSlotId, walkIn: true, vehicleType: slot.vehicleType,
    entryDateTime: entry, expectedExitDateTime: exit, actualEntryTime: entry, totalDuration: q.minutes, baseAmount: amount, finalAmount: amount, bookingStatus: 'active',
  });
  await withQr(b);
  slot.slotStatus = 'occupied';
  await slot.save();
  await recordCash(b, amount, 'booking');
  await log(req, 'walk-in', b);
  emitAvailability(loc._id);
  res.status(201).json(await b.populate(populate));
});
export { User };
