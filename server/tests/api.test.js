// End-to-end API tests. Needs a running MongoDB; uses (and drops) the "parknpay_test" database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.ALLOW_MOCK_PAYMENTS = 'true';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
const uri = process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/parknpay_test';

const { default: app } = await import('../app.js');
const { connectDB } = await import('../config/db.js');
const { default: mongoose } = await import('mongoose');
const { default: bcrypt } = await import('bcryptjs');
const M = await import('../models/index.js');

let base;
let server;
const ctx = {};

async function api(method, url, { token, body, status = 200 } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  assert.equal(res.status, status, `${method} ${url} -> ${res.status} ${data.message}`);
  return data;
}
const later = (minutes) => new Date(Math.ceil((Date.now() + minutes * 60000) / 900000) * 900000).toISOString();
const pay = async (token, ref) => {
  const o = await api('POST', '/payments/create-order', { token, body: ref });
  return api('POST', '/payments/verify', { token, body: { razorpay_order_id: o.orderId, method: 'upi' } });
};

before(async () => {
  await connectDB(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  await M.User.create({ name: 'Admin', email: 'a@x.in', phone: '9000000001', role: 'admin', password: await bcrypt.hash('Password@123', 4) });
});
after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); server.close(); });

test('registration, login and role protection', async () => {
  const reg = (email, role) => api('POST', '/auth/register', { status: 201, body: { name: 'Test User', email, phone: '9876543210', password: 'Password@123', role } });
  ctx.owner = (await reg('o@x.in', 'owner')).token;
  ctx.c1 = (await reg('c1@x.in', 'customer')).token;
  ctx.c2 = (await reg('c2@x.in', 'customer')).token;
  await api('POST', '/auth/register', { status: 400, body: { name: 'Bad', email: 'b@x.in', phone: '9876543210', password: 'Password@123', role: 'admin' } });
  ctx.admin = (await api('POST', '/auth/login', { body: { email: 'a@x.in', password: 'Password@123' } })).token;
  await api('POST', '/auth/login', { status: 401, body: { email: 'a@x.in', password: 'nope' } });
  await api('POST', '/auth/login', { status: 400, body: { email: { $ne: null }, password: 'x' } });
  await api('GET', '/admin/dashboard', { token: ctx.c1, status: 403 });
  await api('GET', '/bookings', { status: 401 });
});

test('owner adds parking and it is immediately searchable', async () => {
  const loc = await api('POST', '/parking', { token: ctx.owner, status: 201, body: { parkingName: 'Test Lot', address: '1 Road', city: 'Pune', pincode: '411001', latitude: 18.52, longitude: 73.85, vehicleTypes: ['four_wheeler'], facilities: ['CCTV'] } });
  ctx.loc = loc._id;
  assert.equal(loc.approvalStatus, 'approved');
  await api('POST', '/parking', { token: ctx.owner, status: 201, body: { parkingName: 'Nanded Lot', address: '2 Road', city: 'Nanded', pincode: '431601', latitude: 19.15, longitude: 77.32, vehicleTypes: ['four_wheeler'] } });
  assert.deepEqual((await api('GET', '/parking?city=Pune')).map((l) => l.city), ['Pune']);
  assert.deepEqual((await api('GET', '/parking?city=Nanded')).map((l) => l.city), ['Nanded']);
  const profile = await api('PUT', '/users/profile', { token: ctx.c1, body: { city: 'Pune' } });
  assert.equal(profile.city, 'Pune');
  assert.equal((await api('GET', '/parking?q=Test')).length, 1);
  assert.equal((await api('GET', `/parking/${loc._id}`))._id, loc._id);
  await api('POST', '/slots', { token: ctx.owner, status: 201, body: { parkingLocationId: loc._id, prefix: 'A', count: 3, vehicleType: 'four_wheeler' } });
  assert.equal((await api('GET', '/parking?q=Test&facilities=CCTV')).length, 1);
  assert.equal((await api('GET', '/parking/nearby?lat=18.52&lng=73.85&radius=5')).length, 1);
  assert.equal((await api('GET', '/parking?city[$ne]=zzz')).length, 1);
  ctx.slots = (await api('GET', `/parking/${loc._id}/availability`)).slots;
  const vehicle = (token, n) => api('POST', '/vehicles', { token, status: 201, body: { vehicleNumber: n, vehicleType: 'four_wheeler' } });
  ctx.v1 = (await vehicle(ctx.c1, 'MH12AA1111'))._id;
  ctx.v2 = (await vehicle(ctx.c2, 'MH12BB2222'))._id;
});

test('availability distinguishes booked, occupied and reserved slots', async () => {
  const [reserved, occupied, booked] = ctx.slots;
  const now = new Date();
  const booking = await M.Booking.create({
    bookingId: 'TEST-BOOKED-DETAIL',
    parkingLocationId: ctx.loc,
    parkingSlotId: booked._id,
    entryDateTime: new Date(+now - 15 * 60000),
    expectedExitDateTime: new Date(+now + 45 * 60000),
    bookingStatus: 'confirmed',
    customerName: 'Private Customer',
    finalAmount: 999,
  });
  await Promise.all([
    M.ParkingSlot.updateOne({ _id: reserved._id }, { slotStatus: 'reserved' }),
    M.ParkingSlot.updateOne({ _id: occupied._id }, { slotStatus: 'occupied' }),
    M.SlotLock.create({ slotId: booked._id, bucket: Math.floor(+now / 900000), bookingId: booking._id, expireAt: booking.expectedExitDateTime }),
  ]);
  try {
    const data = await api('GET', `/parking/${ctx.loc}/availability?from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(new Date(+now + 3600000).toISOString())}`);
    const states = Object.fromEntries(data.slots.map((s) => [s._id, s.state]));
    const bookedDetails = data.slots.find((s) => s._id === booked._id);
    assert.equal(states[reserved._id], 'reserved');
    assert.equal(states[occupied._id], 'occupied');
    assert.equal(states[booked._id], 'booked');
    assert.equal(data.booked, 1);
    assert.deepEqual(bookedDetails.busyPeriods, [{ entryDateTime: booking.entryDateTime.toISOString(), expectedExitDateTime: booking.expectedExitDateTime.toISOString() }]);
    assert.equal('customerName' in bookedDetails, false);
    assert.equal('finalAmount' in bookedDetails, false);
  } finally {
    await Promise.all([
      M.ParkingSlot.updateMany({ _id: { $in: ctx.slots.map((s) => s._id) } }, { slotStatus: 'available' }),
      M.SlotLock.deleteMany({ slotId: { $in: ctx.slots.map((s) => s._id) } }),
      M.Booking.deleteOne({ _id: booking._id }),
    ]);
  }
});

test('concurrent requests for the same slot book it only once', async () => {
  const body = (vehicleId) => ({ parkingSlotId: ctx.slots[0]._id, vehicleId, entryDateTime: later(120), expectedExitDateTime: later(240) });
  const call = (token, v) => fetch(`${base}/bookings`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body(v)) });
  const results = await Promise.all([call(ctx.c1, ctx.v1), call(ctx.c2, ctx.v2)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await M.Booking.countDocuments(), 1);
  await M.Booking.deleteMany({});
  await M.SlotLock.deleteMany({});
});

test('book, pay, scan in, overstay, pay extra, review', async () => {
  const b = await api('POST', '/bookings', { token: ctx.c1, status: 201, body: { parkingSlotId: ctx.slots[0]._id, vehicleId: ctx.v1, entryDateTime: later(0), expectedExitDateTime: later(120) } });
  assert.equal(b.bookingStatus, 'pending_payment');
  assert.ok(b.qrCode.startsWith('data:image/png'));
  assert.ok(!b.qrToken, 'ticket secret is not exposed');
  const ticket = `PNP|${b.bookingId}|${(await M.Booking.findById(b._id).select('+qrToken')).qrToken}`;
  await api('POST', '/bookings/scan', { token: ctx.owner, status: 409, body: { code: ticket } });
  await pay(ctx.c1, { bookingId: b._id });
  await api('GET', `/bookings/${b._id}`, { token: ctx.c2, status: 404 });
  await api('POST', '/bookings/scan', { token: ctx.owner, status: 400, body: { code: `PNP|${b.bookingId}|forged` } });
  await api('POST', '/bookings/scan', { token: ctx.owner, body: { code: ticket } });
  await api('PUT', `/bookings/${b._id}/check-in`, { token: ctx.owner });
  // Pretend the vehicle stayed 90 minutes past its exit time.
  await M.Booking.updateOne({ _id: b._id }, { expectedExitDateTime: new Date(Date.now() - 90 * 60000) });
  const out = await api('PUT', `/bookings/${b._id}/check-out`, { token: ctx.owner });
  assert.equal(out.bookingStatus, 'payment_due');
  assert.equal(out.extraCharges, 90); // 2 started hours x 30 x 1.5
  await pay(ctx.c1, { bookingId: b._id });
  assert.equal((await M.Booking.findById(b._id)).bookingStatus, 'completed');
  await api('POST', '/bookings/scan', { token: ctx.owner, status: 409, body: { code: ticket } });
  await api('POST', '/reviews', { token: ctx.c1, status: 201, body: { bookingId: b._id, rating: 4 } });
  await api('POST', '/reviews', { token: ctx.c1, status: 409, body: { bookingId: b._id, rating: 5 } });
});

test('paying twice for one booking refunds the second payment', async () => {
  const b = await api('POST', '/bookings', { token: ctx.c2, status: 201, body: { parkingSlotId: ctx.slots[1]._id, vehicleId: ctx.v2, entryDateTime: later(3000), expectedExitDateTime: later(3120) } });
  const first = await api('POST', '/payments/create-order', { token: ctx.c2, body: { bookingId: b._id } });
  const second = await api('POST', '/payments/create-order', { token: ctx.c2, body: { bookingId: b._id } });
  await api('POST', '/payments/verify', { token: ctx.c2, body: { razorpay_order_id: first.orderId, method: 'cash' } });
  await api('POST', '/payments/verify', { token: ctx.c2, status: 409, body: { razorpay_order_id: second.orderId } });
  const paid = await M.Payment.find({ bookingId: b._id }).sort('createdAt');
  assert.deepEqual(paid.map((p) => p.refundAmount), [0, b.finalAmount]);
  assert.equal(paid[0].paymentMethod, 'online');
  await api('PUT', `/bookings/${b._id}/cancel`, { token: ctx.c2 });
});

test('coupon, cancellation refund and slot release', async () => {
  await api('POST', '/coupons', { token: ctx.owner, status: 201, body: { couponCode: 'SAVE10', discountType: 'percent', discountValue: 10, expiryDate: later(100000) } });
  const body = { parkingSlotId: ctx.slots[1]._id, vehicleId: ctx.v2, entryDateTime: later(600), expectedExitDateTime: later(720), couponCode: 'save10' };
  const b = await api('POST', '/bookings', { token: ctx.c2, status: 201, body });
  assert.equal(b.finalAmount, b.baseAmount - b.discount);
  assert.ok(b.discount > 0);
  await pay(ctx.c2, { bookingId: b._id });
  const res = await api('PUT', `/bookings/${b._id}/cancel`, { token: ctx.c2 });
  assert.equal(res.refund, b.finalAmount);
  assert.equal((await M.Payment.findOne({ bookingId: b._id })).refundStatus, 'processed');
  await api('POST', '/bookings', { token: ctx.c2, status: 201, body });
});

test('monthly pass makes bookings free', async () => {
  const sub = await api('POST', '/subscriptions', { token: ctx.c1, status: 201, body: { parkingLocationId: ctx.loc, vehicleType: 'four_wheeler', subscriptionType: 'monthly' } });
  await pay(ctx.c1, { subscriptionId: sub._id });
  const b = await api('POST', '/bookings', { token: ctx.c1, status: 201, body: { parkingSlotId: ctx.slots[2]._id, vehicleId: ctx.v1, entryDateTime: later(1500), expectedExitDateTime: later(1620) } });
  assert.equal(b.finalAmount, 0);
  assert.equal(b.bookingStatus, 'confirmed');
});

test('staff walk-in, dashboards and payouts', async () => {
  await api('POST', '/owner/staff', { token: ctx.owner, status: 201, body: { name: 'Gate', email: 's@x.in', phone: '9876500000', password: 'Password@123', parkingLocationId: ctx.loc, permissions: ['scan', 'walkin'] } });
  const staff = (await api('POST', '/auth/login', { body: { email: 's@x.in', password: 'Password@123' } })).token;
  await api('GET', '/bookings', { token: staff, status: 403 });
  await api('GET', '/owner/dashboard', { token: staff, status: 403 });
  const free = (await api('GET', '/staff/location', { token: staff })).slots;
  const w = await api('POST', '/bookings/walk-in', { token: staff, status: 201, body: { parkingSlotId: free.at(-1)._id, customerName: 'Walk In', customerPhone: '9876511111', vehicleNumber: 'mh01zz1', hours: 1 } });
  assert.equal(w.bookingStatus, 'active');
  const dash = await api('GET', '/owner/dashboard', { token: ctx.owner });
  assert.ok(dash.gross > 0 && dash.pendingPayout > 0);
  const [row] = await api('GET', '/admin/payouts', { token: ctx.admin });
  await api('POST', '/admin/payouts', { token: ctx.admin, status: 400, body: { ownerId: row._id, amount: row.pendingPayout + 1 } });
  await api('POST', '/admin/payouts', { token: ctx.admin, status: 201, body: { ownerId: row._id, amount: row.pendingPayout } });
  await api('GET', '/admin/dashboard', { token: ctx.admin });
  await api('GET', '/admin/reports', { token: ctx.admin });
});

test('blocked users lose access', async () => {
  const list = await api('GET', '/admin/users?q=c2@', { token: ctx.admin });
  await api('PUT', `/admin/users/${list[0]._id}`, { token: ctx.admin, body: { isBlocked: true } });
  await api('GET', '/auth/me', { token: ctx.c2, status: 401 });
});
