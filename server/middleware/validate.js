import { z } from 'zod';
import { AppError } from '../utils/helpers.js';

export const validate = (schema) => (req, res, next) => {
  const r = schema.safeParse(req.body ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    return next(new AppError(400, `${i.path.join('.') || 'input'}: ${i.message}`));
  }
  req.body = r.data;
  next();
};

const phone = z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10 digit mobile number');
const password = z.string().min(8, 'At least 8 characters').max(72);
const email = z.string().email().max(120);
const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const vt = z.enum(['two_wheeler', 'four_wheeler', 'suv', 'commercial']);

export const schemas = {
  oid,
  register: z.object({ name: z.string().trim().min(2).max(60), email, phone, password, role: z.enum(['customer', 'owner']).default('customer') }),
  login: z.object({ email, password: z.string().min(1) }),
  profile: z.object({ name: z.string().trim().min(2).max(60).optional(), phone: phone.optional(), city: z.string().trim().max(100).optional() }),
  changePassword: z.object({ currentPassword: z.string(), newPassword: password }),
  forgot: z.object({ email }),
  reset: z.object({ email, otp: z.string().length(6), password }),
  vehicle: z.object({
    vehicleNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9 -]{4,15}$/, 'Invalid registration number'),
    vehicleType: vt, vehicleName: z.string().max(40).optional(), vehicleColor: z.string().max(20).optional(),
  }),
  booking: z.object({
    parkingSlotId: oid, vehicleId: oid,
    entryDateTime: z.coerce.date(), expectedExitDateTime: z.coerce.date(),
    couponCode: z.string().max(30).optional(),
  }),
  walkin: z.object({
    parkingSlotId: oid, customerName: z.string().trim().min(2).max(60), customerPhone: phone,
    vehicleNumber: z.string().trim().toUpperCase().min(4).max(15), hours: z.coerce.number().int().min(1).max(72),
  }),
  staff: z.object({
    name: z.string().trim().min(2), email, phone, password, parkingLocationId: oid,
    permissions: z.array(z.enum(['scan', 'walkin', 'bookings'])).min(1),
  }),
  coupon: z.object({
    couponCode: z.string().trim().regex(/^[A-Za-z0-9]{3,20}$/),
    discountType: z.enum(['percent', 'flat']), discountValue: z.coerce.number().min(1).max(10000),
    minimumAmount: z.coerce.number().min(0).default(0), expiryDate: z.coerce.date(),
    usageLimit: z.coerce.number().int().min(1).default(100), parkingLocationId: oid.optional().or(z.literal('').transform(() => undefined)),
  }).refine((c) => c.discountType !== 'percent' || c.discountValue <= 90, { message: 'Percent discount cannot exceed 90', path: ['discountValue'] }),
  review: z.object({ bookingId: oid, rating: z.coerce.number().int().min(1).max(5), comment: z.string().max(600).optional() }),
  complaint: z.object({ subject: z.string().trim().min(3).max(120), description: z.string().trim().min(5).max(2000), bookingId: oid.optional().or(z.literal('').transform(() => undefined)) }),
  contact: z.object({ contactName: z.string().trim().min(2), contactEmail: email, subject: z.string().trim().min(3).max(120), description: z.string().trim().min(5).max(2000) }),
};
