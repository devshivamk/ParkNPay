import { User, ParkingLocation, ParkingSlot, Booking, Payment, Complaint, Payout, Staff, Vehicle, getSettings } from '../models/index.js';
import { fail, wrap, money, str, rx } from '../utils/helpers.js';
import { series, earnings } from '../services/reports.js';
import { notify, sendMail } from '../services/notify.js';

export const dashboard = wrap(async (req, res) => {
  const [customers, owners, locations, slots, active, completed, cancelled, payments, recentPayments, recentUsers, recentBookings, pending, openComplaints] = await Promise.all([
    User.countDocuments({ role: 'customer' }), User.countDocuments({ role: 'owner' }), ParkingLocation.countDocuments(), ParkingSlot.countDocuments(),
    Booking.countDocuments({ bookingStatus: { $in: ['confirmed', 'active', 'payment_due'] } }), Booking.countDocuments({ bookingStatus: 'completed' }),
    Booking.countDocuments({ bookingStatus: 'cancelled' }), Payment.find({ paymentStatus: 'success' }),
    Payment.find({ paymentStatus: 'success' }).sort('-createdAt').limit(6).populate('bookingId', 'bookingId').populate('userId', 'name'),
    User.find({ role: { $ne: 'admin' } }).sort('-createdAt').limit(6),
    Booking.find({ bookingStatus: { $ne: 'pending_payment' } }).sort('-createdAt').limit(6),
    ParkingLocation.countDocuments({ approvalStatus: 'pending' }), Complaint.countDocuments({ complaintStatus: { $ne: 'resolved' } }),
  ]);
  res.json({
    customers, owners, locations, slots, active, completed, cancelled, pending, openComplaints,
    bookings: active + completed + cancelled,
    revenue: money(payments.reduce((s, p) => s + p.amount - p.refundAmount, 0)),
    commission: money(payments.reduce((s, p) => s + p.commission, 0)),
    monthly: series(payments, 'month', 6), recentPayments, recentUsers, recentBookings,
  });
});

const users = (role) => wrap(async (req, res) => {
  const filter = { role };
  const q = str(req.query.q);
  if (q) filter.$or = [{ name: rx(q) }, { email: rx(q) }, { phone: rx(q) }];
  res.json(await User.find(filter).select('+identityDocuments').sort('-createdAt').limit(500));
});
export const customers = users('customer');
export const owners = users('owner');

export const updateUser = wrap(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u || u.role === 'admin') fail(404, 'User not found');
  for (const k of ['name', 'phone']) if (str(req.body[k])) u[k] = str(req.body[k]);
  if (typeof req.body.isBlocked === 'boolean') u.isBlocked = req.body.isBlocked;
  await u.save();
  res.json(u);
});

export const deleteUser = wrap(async (req, res) => {
  const u = await User.findById(req.params.id);
  if (!u || u.role === 'admin') fail(404, 'User not found');
  const open = { bookingStatus: { $in: ['confirmed', 'active', 'payment_due'] }, $or: [{ userId: u._id }, { ownerId: u._id }] };
  if (await Booking.exists(open)) fail(409, 'This account has open bookings');
  // Financial records are retained, so the account is anonymised rather than removed.
  await User.updateOne({ _id: u._id }, {
    name: 'Deleted user', email: `deleted-${u._id}@removed.invalid`, phone: '0000000000', isBlocked: true,
    $unset: { profileImage: 1 }, identityDocuments: [], favourites: [], $inc: { tokenVersion: 1 },
  });
  await Promise.all([Vehicle.deleteMany({ userId: u._id }), Staff.deleteMany({ ownerId: u._id }), ParkingLocation.updateMany({ ownerId: u._id }, { isActive: false })]);
  res.json({ message: 'Account deleted' });
});

export const parking = wrap(async (req, res) => {
  const filter = {};
  if (str(req.query.status)) filter.approvalStatus = str(req.query.status);
  if (str(req.query.q)) filter.$or = [{ parkingName: rx(str(req.query.q)) }, { city: rx(str(req.query.q)) }];
  res.json(await ParkingLocation.find(filter).select('+documents').sort('-createdAt').populate('ownerId', 'name email phone +identityDocuments'));
});

const setStatus = (status, title) => wrap(async (req, res) => {
  const reason = str(req.body?.reason).slice(0, 300);
  const loc = await ParkingLocation.findByIdAndUpdate(req.params.id, { approvalStatus: status, rejectionReason: status === 'approved' ? '' : reason }, { returnDocument: 'after' });
  if (!loc) fail(404, 'Parking not found');
  await notify(loc.ownerId, title, `${loc.parkingName}: ${title.toLowerCase()}.${reason ? ` Reason: ${reason}` : ''}`, 'approval', { email: true });
  res.json(loc);
});
export const approve = setStatus('approved', 'Parking approved');
export const reject = setStatus('rejected', 'Parking rejected');
export const suspend = setStatus('suspended', 'Parking suspended');

export const payouts = wrap(async (req, res) => {
  const list = await User.find({ role: 'owner' });
  res.json(await Promise.all(list.map(async (o) => {
    const [p, out] = await Promise.all([Payment.find({ ownerId: o._id, paymentStatus: 'success' }), Payout.find({ ownerId: o._id }).sort('-createdAt')]);
    return { _id: o._id, name: o.name, email: o.email, ...earnings(p, out), history: out };
  })));
});

export const pay = wrap(async (req, res) => {
  const ownerId = str(req.body.ownerId);
  const [p, out] = await Promise.all([Payment.find({ ownerId, paymentStatus: 'success' }), Payout.find({ ownerId })]);
  const due = earnings(p, out).pendingPayout;
  const amount = money(req.body.amount);
  if (!(amount > 0) || amount > due) fail(400, `Payout must be between ₹1 and ₹${Math.max(due, 0)}`);
  const payout = await Payout.create({ ownerId, amount, reference: str(req.body.reference).slice(0, 60) });
  await notify(ownerId, 'Payout recorded', `₹${amount} has been paid out to you.`, 'payment', { email: true });
  res.status(201).json(payout);
});

export const reports = wrap(async (req, res) => {
  const [payments, userList, bookings, locations, slots] = await Promise.all([
    Payment.find({ paymentStatus: { $ne: 'created' } }).lean(), User.find({ role: { $ne: 'admin' } }).lean(), Booking.find({ bookingStatus: { $ne: 'pending_payment' } }).lean(),
    ParkingLocation.find().lean(), ParkingSlot.find().lean(),
  ]);
  const ok = payments.filter((p) => p.paymentStatus === 'success');
  const group = (arr, fn) => Object.entries(arr.reduce((m, x) => { const k = fn(x) || 'unknown'; m[k] = (m[k] || 0) + 1; return m; }, {})).map(([label, value]) => ({ label, value }));
  res.json({
    daily: series(ok, 'day', 30), monthly: series(ok, 'month', 12), yearly: series(ok, 'year', 3),
    commissionMonthly: series(ok, 'month', 12, (p) => p.commission),
    userGrowth: series(userList, 'month', 12, () => 1),
    bookingStats: group(bookings, (b) => b.bookingStatus),
    paymentStats: group(payments, (p) => p.paymentStatus),
    methods: group(ok, (p) => p.paymentMethod),
    locations: locations.map((l) => {
      const id = String(l._id);
      const s = slots.filter((x) => String(x.parkingLocationId) === id);
      return {
        name: l.parkingName, city: l.city, rating: l.rating, slots: s.length,
        utilization: s.length ? Math.round((s.filter((x) => x.slotStatus === 'occupied').length / s.length) * 100) : 0,
        bookings: bookings.filter((b) => String(b.parkingLocationId) === id).length,
        revenue: money(ok.filter((p) => String(p.parkingLocationId) === id).reduce((a, p) => a + p.amount - p.refundAmount, 0)),
      };
    }).sort((a, b) => b.revenue - a.revenue),
  });
});

export const complaints = {
  create: wrap(async (req, res) => {
    const d = { ...req.body };
    if (d.bookingId) {
      const b = await Booking.findOne({ _id: d.bookingId, $or: [{ userId: req.user._id }, { ownerId: req.user._id }] });
      if (!b) fail(400, 'Booking not found');
    }
    res.status(201).json(await Complaint.create({ ...d, userId: req.user._id }));
  }),
  contact: wrap(async (req, res) => { await Complaint.create(req.body); res.status(201).json({ message: 'Thanks. We will get back to you soon.' }); }),
  list: wrap(async (req, res) => res.json(await Complaint.find(req.user.role === 'admin' ? {} : { userId: req.user._id }).sort('-createdAt').populate('userId', 'name email role').populate('bookingId', 'bookingId'))),
  respond: wrap(async (req, res) => {
    const c = await Complaint.findById(req.params.id);
    if (!c) fail(404, 'Not found');
    if (str(req.body.adminResponse)) c.adminResponse = str(req.body.adminResponse).slice(0, 2000);
    if (str(req.body.complaintStatus)) c.complaintStatus = str(req.body.complaintStatus);
    await c.save();
    if (c.userId) await notify(c.userId, 'Complaint update', `"${c.subject}": ${c.adminResponse || c.complaintStatus}`, 'complaint');
    else if (c.contactEmail && c.adminResponse) await sendMail(c.contactEmail, `Re: ${c.subject}`, c.adminResponse);
    res.json(c);
  }),
};

export const settings = {
  get: wrap(async (req, res) => res.json(await getSettings())),
  update: wrap(async (req, res) => {
    const s = await getSettings();
    if (req.body.commissionPercent !== undefined) s.commissionPercent = Number(req.body.commissionPercent);
    for (const k of ['supportEmail', 'supportPhone']) if (req.body[k] !== undefined) s[k] = str(req.body[k]);
    await s.save();
    res.json(s);
  }),
};
