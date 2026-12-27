import bcrypt from 'bcryptjs';
import { Booking, Payment, ParkingLocation, Staff, User, Coupon, Review, Payout, ParkingSlot } from '../models/index.js';
import { fail, wrap, money, str } from '../utils/helpers.js';
import { earnings, series } from '../services/reports.js';
import { availability } from '../services/booking.js';
import { notify } from '../services/notify.js';
import { BUCKET_MS } from '../utils/constants.js';

export const dashboard = wrap(async (req, res) => {
  const ownerId = req.user._id;
  const [locations, payments, bookings, payouts] = await Promise.all([
    ParkingLocation.find({ ownerId }),
    Payment.find({ ownerId, paymentStatus: 'success' }),
    Booking.find({ ownerId, bookingStatus: { $nin: ['pending_payment', 'expired'] } }).lean(),
    Payout.find({ ownerId }).sort('-createdAt'),
  ]);
  const live = await Promise.all(locations.map(async (l) => {
    const a = await availability(l, new Date(), new Date(Date.now() + BUCKET_MS));
    return { _id: l._id, parkingName: l.parkingName, image: l.images[0], status: l.approvalStatus, total: a.total, available: a.available, occupied: a.occupied, reserved: a.reserved };
  }));
  const sum = (k) => live.reduce((s, l) => s + l[k], 0);
  const count = (fn) => bookings.reduce((m, b) => { const k = fn(b); m[k] = (m[k] || 0) + 1; return m; }, {});
  const hours = count((b) => b.entryDateTime.getHours());
  const names = Object.fromEntries(locations.map((l) => [String(l._id), l.parkingName]));
  res.json({
    totalBookings: bookings.length,
    completedBookings: bookings.filter((b) => b.bookingStatus === 'completed').length,
    capacity: sum('total'), available: sum('available'), occupied: sum('occupied'), reserved: sum('reserved'),
    occupancy: sum('total') ? Math.round(((sum('occupied') + sum('reserved')) / sum('total')) * 100) : 0,
    ...earnings(payments, payouts),
    revenue: { daily: series(payments, 'day', 14), weekly: series(payments, 'week', 8), monthly: series(payments, 'month', 6), yearly: series(payments, 'year', 3) },
    peakHours: Array.from({ length: 24 }, (_, h) => ({ label: `${h}:00`, value: hours[h] || 0 })),
    vehicleStats: Object.entries(count((b) => b.vehicleType)).map(([label, value]) => ({ label, value })),
    popular: Object.entries(count((b) => String(b.parkingLocationId))).map(([k, value]) => ({ label: names[k], value })).sort((a, b) => b.value - a.value),
    locations: live,
    payouts,
  });
});

export const staff = {
  list: wrap(async (req, res) => res.json(await Staff.find({ ownerId: req.user._id }).populate('parkingLocationId', 'parkingName'))),
  create: wrap(async (req, res) => {
    const { password, email, ...d } = req.body;
    if (!(await ParkingLocation.exists({ _id: d.parkingLocationId, ownerId: req.user._id }))) fail(400, 'Choose one of your locations');
    if (await User.exists({ email: email.toLowerCase() }) || await Staff.exists({ email: email.toLowerCase() })) fail(409, 'That email is already in use');
    const s = await Staff.create({ ...d, email, ownerId: req.user._id, password: await bcrypt.hash(password, 12) });
    res.status(201).json({ _id: s._id });
  }),
  update: wrap(async (req, res) => {
    const s = await Staff.findOne({ _id: req.params.id, ownerId: req.user._id });
    if (!s) fail(404, 'Staff not found');
    const { isActive, permissions, parkingLocationId, name, phone, password } = req.body;
    if (parkingLocationId && !(await ParkingLocation.exists({ _id: parkingLocationId, ownerId: req.user._id }))) fail(400, 'Choose one of your locations');
    Object.assign(s, Object.fromEntries(Object.entries({ isActive, permissions, parkingLocationId, name, phone }).filter(([, v]) => v !== undefined)));
    if (password) { if (String(password).length < 8) fail(400, 'Password needs at least 8 characters'); s.password = await bcrypt.hash(String(password), 12); }
    await s.save();
    res.json({ message: 'Saved' });
  }),
  remove: wrap(async (req, res) => { await Staff.deleteOne({ _id: req.params.id, ownerId: req.user._id }); res.json({ message: 'Removed' }); }),
};

export const staffLocation = wrap(async (req, res) => {
  const loc = await ParkingLocation.findById(req.user.parkingLocationId);
  const slots = await ParkingSlot.find({ parkingLocationId: loc._id, slotStatus: 'available' }).sort('slotNumber').collation({ locale: 'en', numericOrdering: true });
  res.json({ location: loc, slots });
});

export const coupons = {
  list: wrap(async (req, res) => res.json(await Coupon.find(req.user.role === 'owner' ? { ownerId: req.user._id } : {}).sort('-createdAt').populate('parkingLocationId', 'parkingName'))),
  create: wrap(async (req, res) => {
    const owner = req.user.role === 'owner';
    if (owner && req.body.parkingLocationId && !(await ParkingLocation.exists({ _id: req.body.parkingLocationId, ownerId: req.user._id }))) fail(400, 'Choose one of your locations');
    const coupon = await Coupon.create({ ...req.body, ownerId: owner ? req.user._id : undefined });
    // Platform offers go to all customers; an owner's offer goes to people who have booked with them.
    const ids = owner ? await Booking.distinct('userId', { ownerId: req.user._id, userId: { $ne: null } }) : await User.distinct('_id', { role: 'customer', isBlocked: false });
    const off = coupon.discountType === 'percent' ? `${coupon.discountValue}%` : `₹${coupon.discountValue}`;
    await Promise.all(ids.slice(0, 1000).map((id) => notify(id, 'New offer', `Use ${coupon.couponCode} for ${off} off.`, 'offer')));
    res.status(201).json(coupon);
  }),
  toggle: wrap(async (req, res) => {
    const c = await Coupon.findOne({ _id: req.params.id, ...(req.user.role === 'owner' && { ownerId: req.user._id }) });
    if (!c) fail(404, 'Coupon not found');
    c.isActive = !c.isActive;
    await c.save();
    res.json(c);
  }),
  // Offers shown to customers on a parking's page.
  public: wrap(async (req, res) => {
    const loc = await ParkingLocation.findById(str(req.params.parkingId));
    if (!loc) return res.json([]);
    const list = await Coupon.find({ isActive: true, expiryDate: { $gt: new Date() }, $or: [{ ownerId: null }, { ownerId: loc.ownerId, parkingLocationId: { $in: [null, loc._id] } }] });
    res.json(list.filter((c) => c.usedCount < c.usageLimit).map((c) => ({ couponCode: c.couponCode, discountType: c.discountType, discountValue: c.discountValue, minimumAmount: c.minimumAmount })));
  }),
};

export const reviews = wrap(async (req, res) => {
  const ids = await ParkingLocation.find({ ownerId: req.user._id }).distinct('_id');
  res.json(await Review.find({ parkingLocationId: { $in: ids } }).sort('-createdAt').populate('userId', 'name').populate('parkingLocationId', 'parkingName'));
});
export { money };
