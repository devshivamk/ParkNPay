import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { Booking, Payment, Subscription, ParkingLocation, Coupon, getSettings } from '../models/index.js';
import { fail, money, token } from '../utils/helpers.js';
import { HOLDING } from '../utils/constants.js';
import { lockSlot, unlockSlot, release } from './booking.js';
import { notify } from './notify.js';
import { emitAvailability } from './socket.js';

const { keyId, keySecret, webhookSecret } = env.razorpay;
const client = keyId && keySecret ? new Razorpay({ key_id: keyId, key_secret: keySecret }) : null;
export const paymentMode = () => (client ? 'razorpay' : env.allowMockPayments ? 'mock' : 'disabled');

const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

export async function createOrder({ amount, meta }) {
  const mode = paymentMode();
  if (mode === 'disabled') fail(503, 'Online payments are not configured');
  const order = mode === 'razorpay'
    ? await client.orders.create({ amount: Math.round(amount * 100), currency: 'INR', receipt: token(10) })
    : { id: `order_mock_${token(8)}` };
  const { commissionPercent } = await getSettings();
  await Payment.create({ ...meta, amount, commission: money((amount * commissionPercent) / 100), razorpayOrderId: order.id });
  return { orderId: order.id, amount, mode, keyId: mode === 'razorpay' ? keyId : null };
}

export function verifySignature(orderId, paymentId, signature) {
  if (paymentMode() === 'mock') return orderId.startsWith('order_mock_');
  return safeEqual(hmac(keySecret, `${orderId}|${paymentId}`), String(signature || ''));
}
export const verifyWebhook = (raw, signature) => !!webhookSecret && safeEqual(hmac(webhookSecret, raw), String(signature || ''));

export async function issueRefund(payment, amount) {
  if (!(amount > 0)) return;
  payment.refundAmount = money(payment.refundAmount + amount);
  payment.refundStatus = 'pending';
  const { commissionPercent } = await getSettings();
  payment.commission = money(((payment.amount - payment.refundAmount) * commissionPercent) / 100);
  try {
    if (payment.razorpayOrderId?.startsWith('order_mock_') || payment.paymentMethod === 'cash') payment.refundStatus = 'processed';
    else {
      const r = await client.payments.refund(payment.transactionId, { amount: Math.round(amount * 100) });
      payment.refundStatus = r.status === 'processed' ? 'processed' : 'pending';
    }
  } catch (e) {
    console.error('Refund failed:', e.message || e.error?.description);
    payment.refundStatus = 'failed';
  }
  await payment.save();
  await notify(payment.userId, 'Refund update', `Refund of ₹${amount} is ${payment.refundStatus}.`, 'refund', { email: true });
}

/** Marks an order paid exactly once, then applies its effect. Safe to call from both verify and webhook. */
export async function settle(orderId, transactionId, method) {
  const payment = await Payment.findOneAndUpdate(
    { razorpayOrderId: orderId, paymentStatus: { $ne: 'success' } },
    { paymentStatus: 'success', transactionId, ...(method && { paymentMethod: method }) },
    { returnDocument: 'after' },
  );
  if (!payment) return Payment.findOne({ razorpayOrderId: orderId });

  if (payment.purpose === 'subscription') {
    const sub = await Subscription.findById(payment.subscriptionId);
    const current = await Subscription.findOne({ _id: { $ne: sub._id }, userId: sub.userId, parkingLocationId: sub.parkingLocationId, vehicleType: sub.vehicleType, subscriptionStatus: 'active', endDate: { $gt: new Date() } }).sort('-endDate');
    const start = current?.endDate || new Date();
    sub.startDate = start;
    sub.endDate = new Date(+start + (sub.subscriptionType === 'weekly' ? 7 : 30) * 86400000);
    sub.subscriptionStatus = 'active';
    await sub.save();
    await notify(sub.userId, 'Pass activated', `Your ${sub.subscriptionType} parking pass is active until ${sub.endDate.toLocaleDateString('en-IN')}.`, 'subscription', { email: true });
    return payment;
  }

  const booking = await Booking.findById(payment.bookingId);
  const duplicate = await Payment.exists({ _id: { $ne: payment._id }, bookingId: booking._id, purpose: payment.purpose, paymentStatus: 'success', refundStatus: 'none' });
  if (duplicate) {
    await issueRefund(payment, payment.amount);
    return payment;
  }
  if (payment.purpose === 'extra') {
    if (booking.bookingStatus === 'payment_due') {
      booking.bookingStatus = 'completed';
      await booking.save();
      await release(booking);
      await notify(booking.userId, 'Payment received', `Extra-time payment for ${booking.bookingId} received. Booking completed.`, 'payment', { email: true });
    }
    return payment;
  }

  // Booking payment. If the hold lapsed, try to take the slot again; otherwise refund.
  let ok = HOLDING.includes(booking.bookingStatus) || booking.bookingStatus === 'expired';
  if (ok) {
    await unlockSlot(booking._id);
    try { await lockSlot(booking.parkingSlotId, booking._id, booking.entryDateTime, booking.expectedExitDateTime); } catch { ok = false; }
  }
  if (!ok) {
    if (booking.bookingStatus !== 'cancelled') { booking.bookingStatus = 'cancelled'; booking.cancelledAt = new Date(); await booking.save(); }
    await issueRefund(payment, payment.amount);
    return payment;
  }
  booking.bookingStatus = 'confirmed';
  booking.holdExpiresAt = undefined;
  await booking.save();
  if (booking.couponCode) await Coupon.updateOne({ couponCode: booking.couponCode }, { $inc: { usedCount: 1 } });
  emitAvailability(booking.parkingLocationId);
  const loc = await ParkingLocation.findById(booking.parkingLocationId);
  await notify(booking.userId, 'Booking confirmed', `${booking.bookingId} at ${loc.parkingName} on ${booking.entryDateTime.toLocaleString('en-IN')}. Payment of ₹${payment.amount} received.`, 'booking', { email: true });
  await notify(booking.ownerId, 'New booking', `${booking.bookingId} booked at ${loc.parkingName}.`, 'booking');
  return payment;
}
