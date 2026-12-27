import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth, optionalAuth } from '../middleware/auth.js';
import { validate, schemas as s } from '../middleware/validate.js';
import { upload } from '../middleware/upload.js';
import { AppError } from '../utils/helpers.js';
import * as A from '../controllers/auth.js';
import * as U from '../controllers/users.js';
import * as P from '../controllers/parking.js';
import * as B from '../controllers/bookings.js';
import * as Pay from '../controllers/payments.js';
import * as O from '../controllers/owner.js';
import * as Ad from '../controllers/admin.js';
import { env } from '../config/env.js';

const r = Router();
['id', 'parkingId'].forEach((name) => r.param(name, (req, res, next, v) => (s.oid.safeParse(v).success ? next() : next(new AppError(404, 'Not found')))));

const sensitive = rateLimit({ windowMs: 15 * 60000, limit: env.production ? 20 : 500, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts. Try again in a few minutes.' } });
const customer = auth('customer');
const owner = auth('owner');
const manage = auth('owner', 'admin');
const gate = auth('owner', 'staff');
const admin = auth('admin');

// Auth
r.post('/auth/register', sensitive, validate(s.register), A.register);
r.post('/auth/login', sensitive, validate(s.login), A.login);
r.post('/auth/logout', A.logout);
r.post('/auth/forgot-password', sensitive, validate(s.forgot), A.forgot);
r.post('/auth/reset-password', sensitive, validate(s.reset), A.reset);
r.get('/auth/me', auth(), A.me);
r.post('/auth/send-code', sensitive, auth('customer', 'owner'), A.requestVerification);
r.post('/auth/verify-code', sensitive, auth('customer', 'owner'), A.verify);

// Users
const account = auth('customer', 'owner', 'admin');
r.get('/users/profile', auth(), U.profile);
r.put('/users/profile', account, validate(s.profile), U.updateProfile);
r.post('/users/profile/photo', account, ...upload('photo', { max: 1 }), U.photo);
r.post('/users/identity-documents', owner, ...upload('documents', { docs: true }), U.identityDocs);
r.put('/users/change-password', account, validate(s.changePassword), A.changePassword);
r.get('/users/bookings', customer, B.list);
r.get('/users/overview', customer, U.overview);
r.get('/users/favourites', customer, U.favourites);
r.post('/users/favourites/:id', customer, U.toggleFavourite);

// Parking (static paths before :id)
r.post('/parking', owner, P.create);
r.get('/parking', P.search);
r.get('/parking/nearby', P.search);
r.get('/parking/mine', owner, P.mine);
r.get('/parking/:id', optionalAuth, P.details);
r.put('/parking/:id', manage, P.update);
r.delete('/parking/:id', manage, P.remove);
r.get('/parking/:id/availability', P.slotsAvailability);
r.get('/parking/:id/quote', P.estimate);
r.put('/parking/:id/pricing', manage, P.updatePricing);
r.post('/parking/:id/images', manage, ...upload('images'), P.addImages);
r.delete('/parking/:id/images', manage, P.removeImage);
r.post('/parking/:id/documents', manage, ...upload('documents', { docs: true }), P.addDocuments);
r.get('/documents/:name', manage, P.document);

// Slots
r.post('/slots', manage, P.slots.create);
r.get('/slots/:parkingId', manage, P.slots.list);
r.put('/slots/:id', manage, P.slots.update);
r.delete('/slots/:id', manage, P.slots.remove);

// Bookings
r.post('/bookings', customer, validate(s.booking), B.create);
r.post('/bookings/walk-in', gate, validate(s.walkin), B.walkIn);
r.post('/bookings/scan', gate, B.scan);
r.post('/bookings/coupon', customer, B.couponPreview);
r.get('/bookings', auth(), B.list);
r.get('/bookings/:id', auth(), B.get);
r.put('/bookings/:id/cancel', auth('customer', 'owner', 'admin'), B.cancel);
r.put('/bookings/:id/check-in', gate, B.checkIn);
r.put('/bookings/:id/check-out', gate, B.checkOut);
r.put('/bookings/:id/collect-cash', gate, B.collectCash);

// Payments and passes
r.get('/payments/mode', Pay.mode);
r.post('/payments/create-order', customer, Pay.order);
r.post('/payments/verify', customer, Pay.verify);
r.get('/payments/history', account, Pay.history);
r.post('/payments/refund', admin, Pay.refund);
r.post('/subscriptions', customer, Pay.subscribe);
r.get('/subscriptions', customer, Pay.mySubscriptions);

// Vehicles
r.post('/vehicles', customer, validate(s.vehicle), U.vehicles.create);
r.get('/vehicles', customer, U.vehicles.list);
r.put('/vehicles/:id', customer, validate(s.vehicle), U.vehicles.update);
r.delete('/vehicles/:id', customer, U.vehicles.remove);

// Reviews
r.post('/reviews', customer, validate(s.review), P.reviews.create);
r.get('/reviews/mine', customer, P.reviews.mine);
r.get('/reviews/:parkingId', P.reviews.list);
r.delete('/reviews/:id', auth('customer', 'admin'), P.reviews.remove);

// Owner and staff
r.get('/owner/dashboard', owner, O.dashboard);
r.get('/owner/reviews', owner, O.reviews);
r.get('/owner/staff', owner, O.staff.list);
r.post('/owner/staff', owner, validate(s.staff), O.staff.create);
r.put('/owner/staff/:id', owner, O.staff.update);
r.delete('/owner/staff/:id', owner, O.staff.remove);
r.get('/staff/location', auth('staff'), O.staffLocation);
r.get('/coupons', manage, O.coupons.list);
r.post('/coupons', manage, validate(s.coupon), O.coupons.create);
r.put('/coupons/:id/toggle', manage, O.coupons.toggle);
r.get('/coupons/for/:parkingId', O.coupons.public);

// Complaints and contact
r.post('/complaints', auth('customer', 'owner'), validate(s.complaint), Ad.complaints.create);
r.get('/complaints', account, Ad.complaints.list);
r.put('/complaints/:id', admin, Ad.complaints.respond);
r.post('/contact', sensitive, validate(s.contact), Ad.complaints.contact);
r.get('/settings', Ad.settings.get);

// Admin
r.get('/admin/dashboard', admin, Ad.dashboard);
r.get('/admin/users', admin, Ad.customers);
r.get('/admin/owners', admin, Ad.owners);
r.put('/admin/users/:id', admin, Ad.updateUser);
r.delete('/admin/users/:id', admin, Ad.deleteUser);
r.get('/admin/parking', admin, Ad.parking);
r.put('/admin/parking/:id/approve', admin, Ad.approve);
r.put('/admin/parking/:id/reject', admin, Ad.reject);
r.put('/admin/parking/:id/suspend', admin, Ad.suspend);
r.get('/admin/bookings', admin, B.list);
r.get('/admin/payments', admin, Pay.history);
r.get('/admin/payouts', admin, Ad.payouts);
r.post('/admin/payouts', admin, Ad.pay);
r.get('/admin/reports', admin, Ad.reports);
r.put('/admin/settings', admin, Ad.settings.update);

// Notifications
r.get('/notifications', account, U.notifications.list);
r.put('/notifications/read-all', account, U.notifications.readAll);
r.put('/notifications/:id/read', account, U.notifications.read);

export default r;
