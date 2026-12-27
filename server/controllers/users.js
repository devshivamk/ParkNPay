import { User, Booking, Payment, Review, ParkingLocation, Vehicle, Notification } from '../models/index.js';
import { publicUser } from './auth.js';
import { fail, wrap } from '../utils/helpers.js';

export const profile = (req, res) => res.json(publicUser(req.user));

export const updateProfile = wrap(async (req, res) => {
  const update = { ...req.body };
  if (update.phone && update.phone !== req.user.phone) update.phoneVerified = false;
  res.json(publicUser(await User.findByIdAndUpdate(req.user._id, update, { returnDocument: 'after' })));
});

export const photo = wrap(async (req, res) => {
  res.json(publicUser(await User.findByIdAndUpdate(req.user._id, { profileImage: req.saved[0] }, { returnDocument: 'after' })));
});

export const identityDocs = wrap(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $push: { identityDocuments: { $each: req.saved } } });
  res.json({ message: 'Documents uploaded' });
});

export const overview = wrap(async (req, res) => {
  const userId = req.user._id;
  const [bookings, payments, reviews, user, upcoming, activity] = await Promise.all([
    Booking.countDocuments({ userId, bookingStatus: { $nin: ['pending_payment', 'expired'] } }),
    Payment.find({ userId, paymentStatus: 'success' }),
    Review.find({ userId }),
    User.findById(userId),
    Booking.find({ userId, bookingStatus: { $in: ['confirmed', 'active', 'payment_due'] } }).sort('entryDateTime').limit(3).populate('parkingLocationId parkingSlotId'),
    Notification.find({ userId }).sort('-createdAt').limit(5),
  ]);
  res.json({
    totalBookings: bookings,
    totalSpent: payments.reduce((s, p) => s + p.amount - p.refundAmount, 0),
    rating: reviews.length ? +(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : 0,
    favourites: user.favourites.length,
    upcoming, activity,
  });
});

export const favourites = wrap(async (req, res) => {
  const u = await User.findById(req.user._id).populate({ path: 'favourites', match: { approvalStatus: 'approved' } });
  res.json(u.favourites);
});

export const toggleFavourite = wrap(async (req, res) => {
  if (!(await ParkingLocation.exists({ _id: req.params.id }))) fail(404, 'Parking not found');
  const u = await User.findById(req.user._id);
  const i = u.favourites.findIndex((f) => String(f) === req.params.id);
  if (i >= 0) u.favourites.splice(i, 1); else u.favourites.push(req.params.id);
  await u.save();
  res.json({ favourites: u.favourites });
});

export const vehicles = {
  list: wrap(async (req, res) => res.json(await Vehicle.find({ userId: req.user._id }).sort('createdAt'))),
  create: wrap(async (req, res) => res.status(201).json(await Vehicle.create({ ...req.body, userId: req.user._id }))),
  update: wrap(async (req, res) => {
    const v = await Vehicle.findOneAndUpdate({ _id: req.params.id, userId: req.user._id }, req.body, { returnDocument: 'after', runValidators: true });
    if (!v) fail(404, 'Vehicle not found');
    res.json(v);
  }),
  remove: wrap(async (req, res) => {
    if (await Booking.exists({ vehicleId: req.params.id, bookingStatus: { $in: ['confirmed', 'active', 'payment_due'] } })) fail(409, 'This vehicle has an open booking');
    await Vehicle.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.json({ message: 'Removed' });
  }),
};

export const notifications = {
  list: wrap(async (req, res) => res.json(await Notification.find({ userId: req.user._id }).sort('-createdAt').limit(100))),
  read: wrap(async (req, res) => {
    await Notification.updateOne({ _id: req.params.id, userId: req.user._id }, { isRead: true });
    res.json({ message: 'ok' });
  }),
  readAll: wrap(async (req, res) => {
    await Notification.updateMany({ userId: req.user._id }, { isRead: true });
    res.json({ message: 'ok' });
  }),
};
