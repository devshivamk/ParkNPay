import { Booking, SlotLock, ParkingSlot, ParkingLocation, Subscription, User } from '../models/index.js';
import { BUCKET_MS, HOLDING } from '../utils/constants.js';
import { fail } from '../utils/helpers.js';
import { notify } from './notify.js';
import { emitAvailability } from './socket.js';

const buckets = (from, to) => {
  const out = [];
  for (let b = Math.floor(from / BUCKET_MS); b < Math.ceil(to / BUCKET_MS); b += 1) out.push(b);
  return out;
};

export async function lockSlot(slotId, bookingId, from, to, expireAt) {
  // Clear holds that have expired but that MongoDB's TTL task has not removed yet.
  await SlotLock.deleteMany({ slotId, expireAt: { $lte: new Date() } });
  try {
    await SlotLock.insertMany(buckets(+from, +to).map((bucket) => ({ slotId, bucket, bookingId, expireAt })));
  } catch (e) {
    await SlotLock.deleteMany({ bookingId, slotId });
    if (e.code === 11000) fail(409, 'That slot was just booked for this time. Pick another slot.');
    throw e;
  }
}
export const unlockSlot = (bookingId) => SlotLock.deleteMany({ bookingId });

/** Slots of a location with their state for a time window. */
export async function availability(location, from, to) {
  const slots = await ParkingSlot.find({ parkingLocationId: location._id }).sort({ floorNumber: 1, slotNumber: 1 }).collation({ locale: 'en', numericOrdering: true }).lean();
  const locks = await SlotLock.find({
    slotId: { $in: slots.map((s) => s._id) },
    bucket: { $gte: Math.floor(from / BUCKET_MS), $lt: Math.ceil(to / BUCKET_MS) },
    $or: [{ expireAt: null }, { expireAt: { $gt: new Date() } }],
  }).select('slotId bookingId').lean();
  const booked = new Set(locks.map((lock) => String(lock.slotId)));
  const bookings = locks.length ? await Booking.find({
    _id: { $in: locks.map((lock) => lock.bookingId).filter(Boolean) },
    bookingStatus: { $in: HOLDING },
  }).select('parkingSlotId entryDateTime expectedExitDateTime').lean() : [];
  const busyBySlot = new Map();
  for (const booking of bookings) {
    const key = String(booking.parkingSlotId);
    if (!busyBySlot.has(key)) busyBySlot.set(key, []);
    busyBySlot.get(key).push({ entryDateTime: booking.entryDateTime, expectedExitDateTime: booking.expectedExitDateTime });
  }
  const isNow = +from <= Date.now() + BUCKET_MS;
  const list = slots.map((s) => {
    let state = 'available';
    if (s.slotStatus === 'disabled') state = 'disabled';
    else if (s.slotStatus === 'occupied' && isNow) state = 'occupied';
    else if (booked.has(String(s._id))) state = 'booked';
    else if (s.slotStatus === 'reserved') state = 'reserved';
    const busyPeriods = busyBySlot.get(String(s._id));
    return { ...s, state, ...(busyPeriods?.length && { busyPeriods }) };
  });
  const count = (st) => list.filter((s) => s.state === st).length;
  return { total: list.length, available: count('available'), booked: count('booked'), occupied: count('occupied'), reserved: count('reserved'), disabled: count('disabled'), slots: list };
}

export async function occupancyPercent(location, from, to) {
  const a = await availability(location, from, to);
  return a.total ? Math.round(((a.total - a.available) / a.total) * 100) : 0;
}

export async function release(booking) {
  await unlockSlot(booking._id);
  emitAvailability(booking.parkingLocationId);
  const location = await ParkingLocation.findById(booking.parkingLocationId);
  if (!location) return;
  const now = new Date();
  // Exactly one free space means the lot was full a moment ago.
  if ((await availability(location, now, new Date(+now + BUCKET_MS))).available === 1) {
    const fans = await User.find({ favourites: location._id, role: 'customer' }).limit(500);
    await Promise.all(fans.map((u) => notify(u._id, 'Parking available', `A space just opened at ${location.parkingName}.`, 'availability')));
  }
}

/** Housekeeping: expire unpaid holds and no-shows, send reminders, end passes. */
export async function sweep(now = new Date()) {
  const stale = await Booking.find({ $or: [
    { bookingStatus: 'pending_payment', holdExpiresAt: { $lt: now } },
    { bookingStatus: 'confirmed', expectedExitDateTime: { $lt: now } },
  ] });
  for (const b of stale) {
    const noShow = b.bookingStatus === 'confirmed';
    b.bookingStatus = 'expired';
    await b.save();
    await release(b);
    if (noShow) await notify(b.userId, 'Booking expired', `Booking ${b.bookingId} expired because the vehicle did not arrive.`, 'booking');
  }
  const soon = await Booking.find({ bookingStatus: 'active', reminderSent: { $ne: true }, expectedExitDateTime: { $lt: new Date(+now + 15 * 60000) } });
  for (const b of soon) {
    b.reminderSent = true;
    await b.save();
    await notify(b.userId, 'Parking ending soon', `Booking ${b.bookingId} ends at ${b.expectedExitDateTime.toLocaleTimeString('en-IN')}. Extra-time charges apply after that.`, 'reminder', { email: true });
  }
  // A vehicle that overstays keeps its slot locked for the next window.
  const late = await Booking.find({ bookingStatus: { $in: ['active'] }, expectedExitDateTime: { $lt: now } });
  for (const b of late) {
    const from = Math.floor(+now / BUCKET_MS);
    await Promise.all([from, from + 1].map((bucket) =>
      SlotLock.updateOne({ slotId: b.parkingSlotId, bucket }, { $setOnInsert: { bookingId: b._id } }, { upsert: true }).catch(() => {})));
  }
  const ending = await Subscription.find({ subscriptionStatus: 'active', endDate: { $lt: now } });
  for (const s of ending) {
    s.subscriptionStatus = 'expired';
    await s.save();
    const l = await ParkingLocation.findById(s.parkingLocationId);
    await notify(s.userId, 'Pass expired', `Your ${s.subscriptionType} pass for ${l?.parkingName} has expired. Renew it from My Passes.`, 'subscription', { email: true });
  }
}
export { HOLDING };
