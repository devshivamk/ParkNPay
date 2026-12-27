// Fills the database with DEMO data. It wipes existing data first.
import { env } from './config/env.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { connectDB } from './config/db.js';
import * as M from './models/index.js';
import { lockSlot } from './services/booking.js';
import { code, token, money } from './utils/helpers.js';
import { DEFAULT_RATES, BUCKET_MS } from './utils/constants.js';

if (env.production) throw new Error('Refusing to seed (and wipe) a production database');
const local = /\/\/(localhost|127\.0\.0\.1)/.test(env.mongoUri);
if (!local && !process.argv.includes('--yes')) throw new Error('This erases the database. To seed a remote one run: npm run seed -- --yes');
await connectDB();
await mongoose.connection.dropDatabase();
await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

const password = await bcrypt.hash('Password@123', 12);
const mk = (name, email, role, phone) => M.User.create({ name, email, role, phone, password, isVerified: true, phoneVerified: true });
await mk('Admin', 'admin@parknpay.in', 'admin', '9000000001');
const owner = await mk('Rahul Deshmukh', 'owner@parknpay.in', 'owner', '9000000002');
const owner2 = await mk('Sneha Kulkarni', 'owner2@parknpay.in', 'owner', '9000000003');
const shivam = await mk('Shivam', 'customer@parknpay.in', 'customer', '9000000004');
const others = await Promise.all(['Priya Sharma', 'Amit Patil', 'Neha Joshi', 'Karan Mehta'].map((n, i) => mk(n, `${n.split(' ')[0].toLowerCase()}@example.com`, 'customer', `900000001${i}`)));

const lot = (ownerId, parkingName, area, landmark, pincode, latitude, longitude, rate, images, facilities, approvalStatus = 'approved', city = 'Pune') => {
  const rates = { ...DEFAULT_RATES, four_wheeler: { ...DEFAULT_RATES.four_wheeler, hourly: rate } };
  return M.ParkingLocation.create({
    ownerId, parkingName, area, landmark, city, pincode, latitude, longitude, facilities, approvalStatus,
    address: `${landmark}, ${area}`, images: images.map((n) => `/img/garage${n}.svg`),
    description: 'Spacious parking facility with 24/7 security and EV charging station.',
    vehicleTypes: ['two_wheeler', 'four_wheeler', 'suv'], pricing: { rates },
  });
};
const all = ['CCTV', '24/7', 'Covered', 'EV Charging', 'Security Guards', 'Washroom', 'Fire Safety', 'Lighting', 'Wheelchair Access'];
const lots = [
  // Pune
  await lot(owner._id, 'Mega Mall Parking', 'Camp', 'Mega Mall, MG Road', '411001', 18.5167, 73.8791, 30, [1, 2, 3, 1], all),
  await lot(owner._id, 'City Center Parking', 'Shivajinagar', 'City Center, FC Road', '411005', 18.5286, 73.8446, 25, [2, 1, 3], ['CCTV', 'Covered', 'Security Guards', 'Washroom']),
  await lot(owner2._id, 'Central Park Lot', 'Koregaon Park', 'North Main Road', '411001', 18.5362, 73.8939, 25, [3, 2, 1], ['CCTV', '24/7', 'Open', 'Night Parking']),
  await lot(owner2._id, 'Hinjawadi Tech Park', 'Hinjawadi', 'Rajiv Gandhi Infotech Park', '411057', 18.5912, 73.7389, 20, [2, 3], ['CCTV', 'EV Charging', 'Indoor']),
  await lot(owner._id, 'Viman Nagar Plaza', 'Viman Nagar', 'Phoenix Marketcity, Nagar Road', '411014', 18.5621, 73.9167, 30, [1, 3, 2], ['CCTV', '24/7', 'Covered', 'EV Charging', 'Valet']),
  await lot(owner2._id, 'Baner High Street Lot', 'Baner', 'Balewadi High Street', '411045', 18.5679, 73.7793, 25, [2, 1], ['CCTV', 'Lighting', 'Security Guards', 'Washroom']),
  // Mumbai
  await lot(owner._id, 'BKC Corporate Plaza', 'Bandra East', 'Bandra Kurla Complex', '400051', 19.0653, 72.8682, 50, [1, 2, 3], all, 'approved', 'Mumbai'),
  await lot(owner2._id, 'Lower Parel Mall Lot', 'Lower Parel', 'High Street Phoenix, Senapati Bapat Marg', '400013', 18.9949, 72.8258, 45, [2, 3, 1], ['CCTV', '24/7', 'Covered', 'Valet', 'Washroom'], 'approved', 'Mumbai'),
  await lot(owner._id, 'Andheri Link Road Hub', 'Andheri West', 'Infinity Mall, New Link Road', '400053', 19.1411, 72.8309, 40, [3, 1, 2], ['CCTV', 'Covered', 'EV Charging', 'Security Guards'], 'approved', 'Mumbai'),
  await lot(owner2._id, 'Nariman Point Deck', 'Nariman Point', 'Marine Drive Promenade', '400021', 18.9256, 72.8235, 60, [1, 2], ['CCTV', '24/7', 'Security Guards', 'Lighting'], 'approved', 'Mumbai'),
  // Hyderabad
  await lot(owner._id, 'Cyber Towers Parking Hub', 'Madhapur', 'HITEC City Main Road', '500081', 17.4504, 78.3810, 30, [2, 3, 1], all, 'approved', 'Hyderabad'),
  await lot(owner2._id, 'Banjara Hills Arcade', 'Banjara Hills', 'GVK One Mall, Road No. 1', '500034', 17.4192, 78.4485, 35, [1, 2, 3], ['CCTV', 'Covered', 'Valet', 'Washroom'], 'approved', 'Hyderabad'),
  await lot(owner._id, 'Gachibowli Tech Lot', 'Gachibowli', 'Financial District, Nanakramguda', '500032', 17.4401, 78.3489, 25, [3, 2], ['CCTV', '24/7', 'EV Charging', 'Indoor'], 'approved', 'Hyderabad'),
  // Kochi
  await lot(owner2._id, 'Edappally Smart Park', 'Edappally', 'Lulu Mall, NH 66', '682024', 10.0261, 76.3085, 30, [1, 3, 2], all, 'approved', 'Kochi'),
  await lot(owner._id, 'MG Road Metro Lot', 'Ernakulam South', 'MG Road Metro Station', '682016', 9.9693, 76.2892, 25, [2, 1], ['CCTV', '24/7', 'Covered', 'Lighting'], 'approved', 'Kochi'),
  await lot(owner._id, 'Infopark Tech Hub', 'Kakkanad', 'Infopark Phase 1', '682030', 10.0088, 76.3616, 20, [3, 2], ['CCTV', 'EV Charging', 'Security Guards', 'Open'], 'approved', 'Kochi'),
  // Delhi
  await lot(owner._id, 'Connaught Place Underground', 'Connaught Place', 'Block B, Inner Circle', '110001', 28.6328, 77.2197, 50, [1, 2, 3], all, 'approved', 'Delhi'),
  await lot(owner2._id, 'Saket District Lot', 'Saket', 'Select Citywalk, Press Enclave Marg', '110017', 28.5286, 77.2190, 40, [2, 1, 3], ['CCTV', '24/7', 'Covered', 'EV Charging', 'Washroom'], 'approved', 'Delhi'),
  await lot(owner._id, 'Karol Bagh Multi-Level', 'Karol Bagh', 'Ajmal Khan Road', '110005', 28.6496, 77.1906, 35, [3, 1], ['CCTV', 'Covered', 'Security Guards', 'Fire Safety'], 'approved', 'Delhi'),
  await lot(owner2._id, 'Dwarka Sector 14 Plaza', 'Dwarka', 'Vegas Mall, Sector 14', '110078', 28.6009, 77.0298, 30, [2, 3], ['CCTV', 'Indoor', 'Wheelchair Access', 'Lighting'], 'approved', 'Delhi'),
  // Chennai
  await lot(owner._id, 'T. Nagar Multi-Level', 'T. Nagar', 'Pondy Bazaar, Sir Thyagaraya Road', '600017', 13.0418, 80.2341, 35, [1, 2, 3], all, 'approved', 'Chennai'),
  await lot(owner2._id, 'Anna Nagar Tower Park', 'Anna Nagar', 'VR Chennai, Jawaharlal Nehru Road', '600040', 13.0802, 80.1972, 30, [2, 3, 1], ['CCTV', '24/7', 'Covered', 'EV Charging'], 'approved', 'Chennai'),
  await lot(owner._id, 'Velachery Mall Lot', 'Velachery', 'Phoenix Marketcity, Velachery Main Road', '600042', 12.9915, 80.2167, 30, [3, 1, 2], ['CCTV', 'Covered', 'Security Guards', 'Washroom'], 'approved', 'Chennai'),
  // Indore
  await lot(owner2._id, 'Vijay Nagar Square Lot', 'Vijay Nagar', 'C21 Mall, AB Road', '452010', 22.7441, 75.8937, 25, [1, 2, 3], all, 'approved', 'Indore'),
  await lot(owner._id, 'Rajwada Heritage Park', 'Rajwada', 'MG Road, Near Rajwada Palace', '452002', 22.7186, 75.8551, 20, [2, 1], ['CCTV', 'Security Guards', 'Lighting', 'Open'], 'approved', 'Indore'),
  await lot(owner2._id, 'Palasia Central Parking', 'Palasia', 'Treasure Island Mall, South Tukoganj', '452001', 22.7204, 75.8777, 25, [3, 2, 1], ['CCTV', '24/7', 'Covered', 'Washroom'], 'approved', 'Indore'),
  // Pending approval sample
  await lot(owner._id, 'Kothrud Society Parking', 'Kothrud', 'Paud Road', '411038', 18.5074, 73.8077, 20, [3, 1], ['CCTV', 'Open'], 'pending'),
];

const slotsByLot = [];
for (const [i, l] of lots.entries()) {
  const size = l.approvalStatus === 'pending' ? 20 : [100, 60, 80, 40][i % 4];
  const slots = Array.from({ length: size }, (_, n) => ({
    parkingLocationId: l._id, slotNumber: `${'ABCD'[Math.floor(n / 25)]}-${(n % 25) + 1}`, floorNumber: Math.floor(n / 50),
    vehicleType: n % 10 < 6 ? 'four_wheeler' : n % 10 < 8 ? 'two_wheeler' : 'suv',
    slotStatus: n % 17 === 4 ? 'occupied' : 'available',
  }));
  slotsByLot.push(await M.ParkingSlot.insertMany(slots));
}

const vehicle = await M.Vehicle.create({ userId: shivam._id, vehicleNumber: 'MH 12 AB 1234', vehicleType: 'four_wheeler', vehicleName: 'Hyundai i20', vehicleColor: 'White' });
await M.Vehicle.create({ userId: shivam._id, vehicleNumber: 'MH 14 CD 5678', vehicleType: 'two_wheeler', vehicleName: 'Honda Activa', vehicleColor: 'Grey' });
const otherVehicles = await Promise.all(others.map((u, i) => M.Vehicle.create({ userId: u._id, vehicleNumber: `MH 12 XY ${4000 + i}`, vehicleType: 'four_wheeler', vehicleName: 'Sedan' })));

async function booking({ user, v, li, slotIndex, entry, hours, status, at = entry }) {
  const l = lots[li];
  const slot = slotsByLot[li].filter((s) => s.vehicleType === v.vehicleType && s.slotStatus === 'available')[slotIndex];
  const amount = l.pricing.rates[v.vehicleType].hourly * hours;
  const exit = new Date(+entry + hours * 3600000);
  const bookingId = code('PNP');
  const qrToken = token(12);
  const done = status === 'completed';
  const b = await M.Booking.create({
    bookingId, userId: user._id, ownerId: l.ownerId, parkingLocationId: l._id, parkingSlotId: slot._id, vehicleId: v._id,
    vehicleNumber: v.vehicleNumber, vehicleType: v.vehicleType, customerName: user.name, customerPhone: user.phone,
    entryDateTime: entry, expectedExitDateTime: exit, actualEntryTime: done ? entry : undefined, actualExitTime: done ? exit : undefined,
    totalDuration: hours * 60, baseAmount: amount, finalAmount: amount, bookingStatus: status, qrToken,
    qrCode: await QRCode.toDataURL(`PNP|${bookingId}|${qrToken}`, { margin: 1, width: 360 }), createdAt: at,
  });
  await M.Payment.create({
    bookingId: b._id, userId: user._id, ownerId: l.ownerId, parkingLocationId: l._id, amount, commission: money(amount * 0.1),
    paymentMethod: ['upi', 'card', 'netbanking', 'wallet'][slotIndex % 4], transactionId: `pay_demo_${token(5)}`, razorpayOrderId: `order_mock_${token(5)}`,
    paymentStatus: 'success', createdAt: at,
  });
  if (status === 'confirmed') await lockSlot(slot._id, b._id, entry, exit);
  return b;
}

const approvedIndices = lots.map((l, idx) => (l.approvalStatus === 'approved' ? idx : -1)).filter((idx) => idx !== -1);
const day = 86400000;
const at = (offset, h) => { const d = new Date(Date.now() + offset * day); d.setHours(h, 0, 0, 0); return d; };
for (let i = 1; i <= approvedIndices.length * 10; i += 1) {
  const u = i % 4;
  const offset = -(i <= 70 ? (i % 14) + 1 : 15 + ((i * 7) % 160));
  await booking({ user: others[u], v: otherVehicles[u], li: approvedIndices[i % approvedIndices.length], slotIndex: i % 12, entry: at(offset, 8 + (i % 11)), hours: 1 + (i % 5), status: 'completed' });
}
const completed = [];
for (const [i, offset] of [-2, -9].entries()) completed.push(await booking({ user: shivam, v: vehicle, li: i, slotIndex: 1, entry: at(offset, 11), hours: 2, status: 'completed' }));
const next = new Date(Math.ceil((Date.now() + day) / BUCKET_MS) * BUCKET_MS);
next.setHours(11, 0, 0, 0);
await booking({ user: shivam, v: vehicle, li: 0, slotIndex: 11, entry: next, hours: 2, status: 'confirmed', at: new Date() });

const comments = ['Easy entry with the QR code.', 'Clean and well lit.', 'Good security, a bit busy in the evening.', 'Found my slot quickly.'];
for (const [idx, li] of approvedIndices.entries()) {
  const l = lots[li];
  const done = await M.Booking.find({ parkingLocationId: l._id, bookingStatus: 'completed', _id: { $nin: completed.map((c) => c._id) } }).limit(6);
  const ratings = done.map((_, i) => (i % 3 === idx % 3 ? 4 : 5));
  await M.Review.insertMany(done.map((b, i) => ({ userId: b.userId, parkingLocationId: l._id, bookingId: b._id, rating: ratings[i], comment: comments[(i + idx) % 4] })));
  await M.ParkingLocation.updateOne({ _id: l._id }, { reviewCount: done.length, rating: +(ratings.reduce((a, b) => a + b, 0) / done.length).toFixed(1) });
}
await M.Review.create({ userId: shivam._id, parkingLocationId: lots[1]._id, bookingId: completed[1]._id, rating: 5, comment: 'Smooth experience.' });
await M.User.updateOne({ _id: shivam._id }, { favourites: [lots[0]._id, lots[2]._id] });
await M.Staff.create({ ownerId: owner._id, parkingLocationId: lots[0]._id, name: 'Vijay (Gate 1)', email: 'staff@parknpay.in', phone: '9000000005', password, permissions: ['scan', 'walkin', 'bookings'] });
await M.Coupon.create({ couponCode: 'WELCOME20', discountType: 'percent', discountValue: 20, minimumAmount: 50, expiryDate: new Date(Date.now() + 180 * day), usageLimit: 1000 });
await M.Notification.insertMany([
  { userId: shivam._id, title: 'Booking confirmed', message: 'Your slot at Mega Mall Parking is reserved for tomorrow.', notificationType: 'booking' },
  { userId: shivam._id, title: 'Offer for you', message: 'Use WELCOME20 for 20% off bookings above ₹50.', notificationType: 'offer' },
]);
await M.Complaint.create({ userId: others[0]._id, subject: 'Charged extra at exit', description: 'I left on time but was asked to pay extra.' });
await M.getSettings();

console.log(`
Demo data ready. Password for every account: Password@123
  Customer  customer@parknpay.in
  Owner     owner@parknpay.in
  Staff     staff@parknpay.in
  Admin     admin@parknpay.in
`);
await mongoose.disconnect();
