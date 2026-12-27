import fs from 'node:fs';
import path from 'node:path';
import { ParkingLocation, ParkingSlot, Booking, Review, User, Staff } from '../models/index.js';
import { availability, occupancyPercent } from '../services/booking.js';
import { quote, rateFor, isOpen, surge } from '../services/pricing.js';
import { privateDir } from '../middleware/upload.js';
import { emitAvailability } from '../services/socket.js';
import { notify } from '../services/notify.js';
import { fail, wrap, rx, str } from '../utils/helpers.js';
import { VEHICLE_TYPES, FACILITIES, HOLDING, BUCKET_MS } from '../utils/constants.js';

const km = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

export async function ownedLocation(req, locationId = req.params.id) {
  const filter = { _id: locationId };
  if (req.user.role === 'owner') filter.ownerId = req.user._id;
  else if (req.user.role !== 'admin') fail(403, 'Not allowed');
  const loc = await ParkingLocation.findOne(filter);
  if (!loc) fail(404, 'Parking location not found');
  return loc;
}

async function summarise(loc, type) {
  const now = Date.now();
  const a = await availability(loc, new Date(now), new Date(now + BUCKET_MS));
  const vt = VEHICLE_TYPES.includes(type) ? type : loc.vehicleTypes.includes('four_wheeler') ? 'four_wheeler' : loc.vehicleTypes[0] || 'four_wheeler';
  const { documents, ...rest } = loc.toObject();
  return { ...rest, total: a.total, available: a.available, occupied: a.occupied, reserved: a.reserved, rates: rateFor(loc, vt), price: rateFor(loc, vt).hourly };
}

export const search = wrap(async (req, res) => {
  const filter = { approvalStatus: 'approved', isActive: true };
  const q = str(req.query.q);
  if (q) filter.$or = ['parkingName', 'city', 'area', 'landmark', 'pincode', 'address'].map((f) => ({ [f]: rx(q) }));
  if (str(req.query.city)) filter.city = rx(str(req.query.city));
  if (str(req.query.pincode)) filter.pincode = str(req.query.pincode);
  const type = str(req.query.vehicleType);
  if (VEHICLE_TYPES.includes(type)) filter.vehicleTypes = type;
  const wanted = str(req.query.facilities).split(',').filter((f) => FACILITIES.includes(f));
  if (wanted.length) filter.facilities = { $all: wanted };

  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const hasPos = Number.isFinite(lat) && Number.isFinite(lng) && str(req.query.lat) !== '';
  if (req.path === '/nearby') {
    if (!hasPos) fail(400, 'lat and lng are required');
    const radius = Math.min(Number(req.query.radius) || 10, 100);
    filter.geo = { $geoWithin: { $centerSphere: [[lng, lat], radius / 6378.1] } };
  }

  const list = await Promise.all((await ParkingLocation.find(filter).limit(100)).map(async (l) => {
    const s = await summarise(l, type);
    if (hasPos) s.distance = +km(lat, lng, l.latitude, l.longitude).toFixed(1);
    return s;
  }));
  const sort = str(req.query.sort) || (hasPos ? 'distance' : 'rating');
  list.sort((a, b) => (sort === 'price' ? a.price - b.price : sort === 'distance' ? (a.distance ?? 0) - (b.distance ?? 0) : b.rating - a.rating));
  res.json(list);
});

export const details = wrap(async (req, res) => {
  const loc = await ParkingLocation.findById(req.params.id);
  if (!loc) fail(404, 'Parking not found');
  const mine = req.user && (req.user.role === 'admin' || String(loc.ownerId) === String(req.user._id));
  if (!mine && (loc.approvalStatus !== 'approved' || !loc.isActive)) fail(404, 'Parking not found');
  res.json(await summarise(loc, str(req.query.vehicleType)));
});

const windowFrom = (q) => {
  const from = q.from ? new Date(q.from) : new Date();
  const to = q.to ? new Date(q.to) : new Date(+from + 3600000);
  if (Number.isNaN(+from) || Number.isNaN(+to) || to <= from || to - from > 31 * 86400000) fail(400, 'Invalid time window');
  return { from, to };
};

export const slotsAvailability = wrap(async (req, res) => {
  const loc = await ParkingLocation.findById(req.params.id);
  if (!loc) fail(404, 'Parking not found');
  const { from, to } = windowFrom(req.query);
  const a = await availability(loc, from, to);
  const type = str(req.query.vehicleType);
  if (VEHICLE_TYPES.includes(type)) a.slots = a.slots.filter((s) => s.vehicleType === type);
  res.json({ ...a, open: isOpen(loc, from, to) });
});

export const estimate = wrap(async (req, res) => {
  const loc = await ParkingLocation.findById(req.params.id);
  if (!loc) fail(404, 'Parking not found');
  const { from, to } = windowFrom(req.query);
  const type = VEHICLE_TYPES.includes(req.query.vehicleType) ? req.query.vehicleType : 'four_wheeler';
  res.json(quote(loc, type, from, to, await occupancyPercent(loc, from, to)));
});

const clean = (body) => {
  const out = {};
  for (const k of ['parkingName', 'description', 'address', 'area', 'landmark', 'city', 'pincode', 'openingTime', 'closingTime']) if (k in body) out[k] = str(body[k]).slice(0, 1000);
  for (const k of ['latitude', 'longitude']) if (k in body && body[k] !== '') out[k] = Number(body[k]);
  if (Array.isArray(body.facilities)) out.facilities = body.facilities.filter((f) => FACILITIES.includes(f));
  if (Array.isArray(body.vehicleTypes)) out.vehicleTypes = body.vehicleTypes.filter((v) => VEHICLE_TYPES.includes(v));
  if ('isActive' in body) out.isActive = !!body.isActive;
  if ('pincode' in out && !/^\d{6}$/.test(out.pincode)) fail(400, 'PIN code must be 6 digits');
  return out;
};

export const create = wrap(async (req, res) => {
  const data = clean(req.body);
  if (!data.vehicleTypes?.length) fail(400, 'Select at least one vehicle category');
  const loc = await ParkingLocation.create({ ...data, ownerId: req.user._id, approvalStatus: 'pending' });
  const admins = await User.find({ role: 'admin' });
  await Promise.all(admins.map((a) => notify(a._id, 'New parking registration', `${loc.parkingName} is waiting for approval.`, 'approval')));
  res.status(201).json(loc);
});

export const update = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  const data = clean(req.body);
  const moved = ['address', 'latitude', 'longitude'].some((k) => k in data && data[k] !== loc[k]);
  loc.set(data);
  // Moving an approved (or rejected) lot sends it back for verification.
  if (req.user.role === 'owner' && ((moved && loc.approvalStatus === 'approved') || loc.approvalStatus === 'rejected')) loc.approvalStatus = 'pending';
  await loc.save();
  res.json(loc);
});

export const remove = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  if (await Booking.exists({ parkingLocationId: loc._id, bookingStatus: { $in: HOLDING } })) fail(409, 'There are open bookings for this location');
  if (await Booking.exists({ parkingLocationId: loc._id })) {
    loc.isActive = false; // keep history for reports
    await loc.save();
  } else {
    await Promise.all([loc.deleteOne(), ParkingSlot.deleteMany({ parkingLocationId: loc._id }), Staff.deleteMany({ parkingLocationId: loc._id })]);
  }
  res.json({ message: 'Removed' });
});

export const mine = wrap(async (req, res) => {
  const list = await ParkingLocation.find({ ownerId: req.user._id }).select('+documents').sort('-createdAt');
  res.json(await Promise.all(list.map(async (l) => ({ ...(await summarise(l)), documentCount: l.documents?.length || 0 }))));
});

export const addImages = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  loc.images.push(...req.saved);
  if (loc.images.length > 12) fail(400, 'Up to 12 photos per location');
  await loc.save();
  res.json(loc);
});
export const removeImage = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  loc.images.pull(str(req.body.url));
  await loc.save();
  res.json(loc);
});
export const addDocuments = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  await ParkingLocation.updateOne({ _id: loc._id }, { $push: { documents: { $each: req.saved } } });
  res.json({ message: 'Documents uploaded' });
});

export const document = wrap(async (req, res) => {
  const name = path.basename(req.params.name);
  if (req.user.role !== 'admin') {
    const ok = await ParkingLocation.exists({ ownerId: req.user._id, documents: name })
      || await User.exists({ _id: req.user._id, identityDocuments: name });
    if (!ok) fail(404, 'Not found');
  }
  const file = path.join(privateDir, name);
  if (!fs.existsSync(file)) fail(404, 'Not found');
  res.sendFile(file);
});

export const updatePricing = wrap(async (req, res) => {
  const loc = await ownedLocation(req);
  const b = req.body || {};
  const n = (v, min, max, d) => (v === '' || v == null || !Number.isFinite(+v) ? d : Math.min(max, Math.max(min, +v)));
  const rates = {};
  for (const t of VEHICLE_TYPES) {
    const r = { ...rateFor(loc, t) };
    for (const k of Object.keys(r)) r[k] = n(b.rates?.[t]?.[k], 0, 1000000, r[k]);
    rates[t] = r;
  }
  loc.pricing = {
    rates,
    freeMinutes: n(b.freeMinutes, 0, 60, 15),
    weekendMultiplier: n(b.weekendMultiplier, 0.5, 5, 1),
    holidayMultiplier: n(b.holidayMultiplier, 0.5, 5, 1),
    holidays: (b.holidays || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    events: (b.events || []).filter((e) => e.from && e.to).map((e) => ({ name: str(e.name).slice(0, 40), from: e.from, to: e.to, multiplier: n(e.multiplier, 1, 5, 1) })),
    peakHours: (b.peakHours || []).map((p) => ({ start: n(p.start, 0, 23, 0), end: n(p.end, 1, 24, 24), multiplier: n(p.multiplier, 1, 5, 1) })),
    demand: { enabled: !!b.demand?.enabled, threshold: n(b.demand?.threshold, 10, 100, 80), multiplier: n(b.demand?.multiplier, 1, 3, 1.2) },
    extraTimeMultiplier: n(b.extraTimeMultiplier, 1, 5, 1.5),
    cancellation: { fullRefundHours: n(b.cancellation?.fullRefundHours, 0, 168, 2), partialRefundPercent: n(b.cancellation?.partialRefundPercent, 0, 100, 50) },
  };
  await loc.save();
  res.json(loc);
});

// ---- slots ----
export const slots = {
  list: wrap(async (req, res) => {
    const loc = await ownedLocation(req, req.params.parkingId);
    const a = await availability(loc, new Date(), new Date(Date.now() + BUCKET_MS));
    const open = await Booking.find({ parkingLocationId: loc._id, bookingStatus: { $in: ['confirmed', 'active', 'payment_due'] } }).sort('entryDateTime').lean();
    a.slots = a.slots.map((s) => ({ ...s, bookings: open.filter((b) => String(b.parkingSlotId) === String(s._id)) }));
    res.json(a);
  }),
  // Creates one slot, or a numbered run such as A-1 … A-20.
  create: wrap(async (req, res) => {
    const loc = await ownedLocation(req, req.body.parkingLocationId);
    const { vehicleType, floorNumber = 0 } = req.body;
    const prefix = str(req.body.prefix).slice(0, 6);
    const count = Math.min(Math.max(parseInt(req.body.count, 10) || 1, 1), 200);
    const start = Math.max(parseInt(req.body.start, 10) || 1, 0);
    if (!VEHICLE_TYPES.includes(vehicleType)) fail(400, 'Choose a vehicle category');
    const docs = Array.from({ length: count }, (_, i) => ({
      parkingLocationId: loc._id, vehicleType, floorNumber: Number(floorNumber) || 0, slotNumber: `${prefix}${prefix ? '-' : ''}${start + i}`,
    }));
    if (await ParkingSlot.exists({ parkingLocationId: loc._id, slotNumber: { $in: docs.map((d) => d.slotNumber) } })) fail(409, 'Some of those slot numbers already exist');
    await ParkingSlot.insertMany(docs);
    if (!loc.vehicleTypes.includes(vehicleType)) { loc.vehicleTypes.push(vehicleType); await loc.save(); }
    emitAvailability(loc._id);
    res.status(201).json({ created: count });
  }),
  update: wrap(async (req, res) => {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) fail(404, 'Slot not found');
    await ownedLocation(req, slot.parkingLocationId);
    const { slotStatus, vehicleType, floorNumber } = req.body;
    if (slotStatus) slot.slotStatus = slotStatus;
    if (vehicleType) slot.vehicleType = vehicleType;
    if (floorNumber !== undefined) slot.floorNumber = floorNumber;
    await slot.save();
    emitAvailability(slot.parkingLocationId);
    res.json(slot);
  }),
  remove: wrap(async (req, res) => {
    const slot = await ParkingSlot.findById(req.params.id);
    if (!slot) fail(404, 'Slot not found');
    await ownedLocation(req, slot.parkingLocationId);
    if (await Booking.exists({ parkingSlotId: slot._id, bookingStatus: { $in: HOLDING } })) fail(409, 'This slot has open bookings');
    await slot.deleteOne();
    emitAvailability(slot.parkingLocationId);
    res.json({ message: 'Removed' });
  }),
};

export const reviews = {
  list: wrap(async (req, res) => res.json(await Review.find({ parkingLocationId: req.params.parkingId }).sort('-createdAt').limit(100).populate('userId', 'name profileImage'))),
  create: wrap(async (req, res) => {
    const b = await Booking.findOne({ _id: req.body.bookingId, userId: req.user._id, bookingStatus: 'completed' });
    if (!b) fail(400, 'You can review a parking only after a completed booking');
    const r = await Review.create({ ...req.body, userId: req.user._id, parkingLocationId: b.parkingLocationId });
    await rerate(b.parkingLocationId);
    res.status(201).json(r);
  }),
  mine: wrap(async (req, res) => res.json(await Review.find({ userId: req.user._id }).sort('-createdAt').populate('parkingLocationId', 'parkingName'))),
  remove: wrap(async (req, res) => {
    const filter = { _id: req.params.id, ...(req.user.role !== 'admin' && { userId: req.user._id }) };
    const r = await Review.findOneAndDelete(filter);
    if (!r) fail(404, 'Review not found');
    await rerate(r.parkingLocationId);
    res.json({ message: 'Removed' });
  }),
};

async function rerate(locationId) {
  const all = await Review.find({ parkingLocationId: locationId });
  await ParkingLocation.updateOne({ _id: locationId }, {
    reviewCount: all.length,
    rating: all.length ? +(all.reduce((s, r) => s + r.rating, 0) / all.length).toFixed(1) : 0,
  });
}
export { surge };
