import { Booking, Payment, Subscription, ParkingLocation } from '../models/index.js';
import { createOrder, verifySignature, verifyWebhook, settle, paymentMode, issueRefund } from '../services/payment.js';
import { rateFor } from '../services/pricing.js';
import { fail, wrap, str, money } from '../utils/helpers.js';
import { VEHICLE_TYPES, HOLD_MINUTES } from '../utils/constants.js';

export const order = wrap(async (req, res) => {
  const userId = req.user._id;
  if (req.body.subscriptionId) {
    const sub = await Subscription.findOne({ _id: str(req.body.subscriptionId), userId, subscriptionStatus: 'pending' });
    if (!sub) fail(404, 'Pass not found');
    const loc = await ParkingLocation.findById(sub.parkingLocationId);
    return res.json(await createOrder({ amount: sub.amount, meta: { subscriptionId: sub._id, userId, ownerId: loc.ownerId, parkingLocationId: loc._id, purpose: 'subscription' } }));
  }
  const b = await Booking.findOne({ _id: str(req.body.bookingId), userId });
  if (!b) fail(404, 'Booking not found');
  let amount;
  let purpose = 'booking';
  if (b.bookingStatus === 'pending_payment') {
    if (b.holdExpiresAt < new Date()) fail(409, `Your ${HOLD_MINUTES}-minute hold expired. Please book again.`);
    amount = b.finalAmount;
  } else if (b.bookingStatus === 'payment_due') {
    amount = b.extraCharges;
    purpose = 'extra';
  } else fail(409, 'Nothing to pay for this booking');
  res.json(await createOrder({ amount, meta: { bookingId: b._id, userId, ownerId: b.ownerId, parkingLocationId: b.parkingLocationId, purpose } }));
});

export const verify = wrap(async (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature, method } = req.body;
  const payment = await Payment.findOne({ razorpayOrderId: str(orderId), userId: req.user._id });
  if (!payment) fail(404, 'Order not found');
  if (!verifySignature(payment.razorpayOrderId, str(paymentId), signature)) {
    if (payment.paymentStatus === 'created') { payment.paymentStatus = 'failed'; await payment.save(); }
    fail(400, 'Payment verification failed');
  }
  const done = await settle(payment.razorpayOrderId, str(paymentId) || `pay_mock_${Date.now()}`, ['upi', 'card', 'netbanking', 'wallet'].includes(method) ? method : 'online');
  if (done.refundAmount >= done.amount) fail(409, 'This payment could not be applied (slot taken or already paid). It is being refunded.');
  res.json({ message: 'Payment successful', payment: done });
});

export const webhook = wrap(async (req, res) => {
  if (!verifyWebhook(req.body, req.headers['x-razorpay-signature'])) fail(400, 'Bad signature');
  const event = JSON.parse(req.body.toString());
  const p = event.payload?.payment?.entity;
  if (event.event === 'payment.captured' && p) await settle(p.order_id, p.id, p.method);
  if (event.event === 'payment.failed' && p) await Payment.updateOne({ razorpayOrderId: p.order_id, paymentStatus: 'created' }, { paymentStatus: 'failed' });
  if (event.event === 'refund.processed') await Payment.updateOne({ transactionId: event.payload.refund.entity.payment_id }, { refundStatus: 'processed' });
  res.json({ ok: true });
});

export const history = wrap(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : req.user.role === 'owner' ? { ownerId: req.user._id } : { userId: req.user._id };
  res.json(await Payment.find({ ...filter, paymentStatus: { $ne: 'created' } }).sort('-createdAt').limit(300)
    .populate('bookingId', 'bookingId').populate('parkingLocationId', 'parkingName').populate('userId', 'name'));
});

export const refund = wrap(async (req, res) => {
  const p = await Payment.findOne({ _id: str(req.body.paymentId), paymentStatus: 'success' });
  if (!p) fail(404, 'Payment not found');
  const left = money(p.amount - p.refundAmount);
  // Retrying a failed refund re-sends the amount that did not go through.
  if (p.refundStatus === 'failed') { const again = p.refundAmount; p.refundAmount = 0; await issueRefund(p, again); return res.json(p); }
  const amount = money(Number(req.body.amount) || left);
  if (amount <= 0 || amount > left) fail(400, `Refund must be between ₹1 and ₹${left}`);
  await issueRefund(p, amount);
  res.json(p);
});

export const mode = (req, res) => res.json({ mode: paymentMode() });

export const subscribe = wrap(async (req, res) => {
  const { parkingLocationId, vehicleType, subscriptionType } = req.body;
  if (!VEHICLE_TYPES.includes(vehicleType) || !['weekly', 'monthly'].includes(subscriptionType)) fail(400, 'Choose a vehicle type and pass duration');
  const loc = await ParkingLocation.findOne({ _id: str(parkingLocationId), approvalStatus: 'approved', isActive: true });
  if (!loc || !loc.vehicleTypes.includes(vehicleType)) fail(400, 'This parking does not offer that pass');
  const amount = rateFor(loc, vehicleType)[subscriptionType];
  const sub = await Subscription.create({ userId: req.user._id, parkingLocationId: loc._id, vehicleType, subscriptionType, amount });
  res.status(201).json(sub);
});
export const mySubscriptions = wrap(async (req, res) => res.json(await Subscription.find({ userId: req.user._id, subscriptionStatus: { $ne: 'pending' } }).sort('-endDate').populate('parkingLocationId', 'parkingName')));
