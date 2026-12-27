import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { User, Staff, Otp } from '../models/index.js';
import { signToken } from '../middleware/auth.js';
import { fail, wrap, sha } from '../utils/helpers.js';
import { sendMail, sendSms, delivery } from '../services/notify.js';
import { env } from '../config/env.js';

export const publicUser = (u) => {
  const { password, tokenVersion, identityDocuments, activity, ...rest } = u.toObject ? u.toObject() : u;
  return rest;
};

async function sendOtp(user, purpose) {
  const otp = String(crypto.randomInt(100000, 1000000));
  await Otp.deleteMany({ userId: user._id, purpose });
  await Otp.create({ userId: user._id, purpose, codeHash: sha(otp), expiresAt: new Date(Date.now() + 10 * 60000) });
  const text = `Your ParkNPay code is ${otp}. It is valid for 10 minutes.`;
  if (purpose === 'phone') await sendSms(user.phone, text);
  else await sendMail(user.email, 'ParkNPay verification code', text);
  // Local development only: show the code on screen when no mail/SMS provider is configured.
  const configured = purpose === 'phone' ? delivery.sms : delivery.email;
  return env.showDevOtp && !configured ? otp : undefined;
}

async function checkOtp(userId, purpose, value) {
  const rec = await Otp.findOneAndUpdate({ userId, purpose, expiresAt: { $gt: new Date() } }, { $inc: { attempts: 1 } }, { returnDocument: 'after' });
  if (!rec || rec.attempts > 5 || rec.codeHash !== sha(value)) fail(400, 'Invalid or expired code');
  await rec.deleteOne();
}

export const register = wrap(async (req, res) => {
  const { email, password, ...data } = req.body;
  if (await User.exists({ email: email.toLowerCase() }) || await Staff.exists({ email: email.toLowerCase() })) fail(409, 'An account with this email already exists');
  const user = await User.create({ ...data, email, password: await bcrypt.hash(password, 12) });
  const devOtp = await sendOtp(user, 'email');
  res.status(201).json({ token: signToken(user), user: publicUser(user), devOtp });
});

export const login = wrap(async (req, res) => {
  const email = req.body.email.toLowerCase();
  let account = await User.findOne({ email }).select('+password');
  let kind = 'user';
  if (!account) { account = await Staff.findOne({ email }).select('+password'); kind = 'staff'; }
  if (!account || !(await bcrypt.compare(req.body.password, account.password))) fail(401, 'Wrong email or password');
  if (account.isBlocked || account.isActive === false) fail(403, 'This account is blocked. Contact support.');
  const user = publicUser(account);
  if (kind === 'staff') user.role = 'staff';
  res.json({ token: signToken(account, kind), user });
});

export const logout = (req, res) => res.json({ message: 'Logged out' });
export const me = (req, res) => res.json(publicUser(req.user));

export const requestVerification = wrap(async (req, res) => {
  const type = req.body.type === 'phone' ? 'phone' : 'email';
  res.json({ message: `Code sent to your ${type}`, devOtp: await sendOtp(req.user, type) });
});

export const verify = wrap(async (req, res) => {
  const type = req.body.type === 'phone' ? 'phone' : 'email';
  await checkOtp(req.user._id, type, String(req.body.otp || ''));
  const user = await User.findByIdAndUpdate(req.user._id, type === 'phone' ? { phoneVerified: true } : { isVerified: true }, { returnDocument: 'after' });
  res.json(publicUser(user));
});

export const forgot = wrap(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  const devOtp = user ? await sendOtp(user, 'reset') : undefined;
  res.json({ message: 'If that email is registered, a reset code has been sent.', devOtp });
});

export const reset = wrap(async (req, res) => {
  const user = await User.findOne({ email: req.body.email.toLowerCase() });
  if (!user) fail(400, 'Invalid or expired code');
  await checkOtp(user._id, 'reset', req.body.otp);
  user.password = await bcrypt.hash(req.body.password, 12);
  user.tokenVersion += 1;
  await user.save();
  res.json({ message: 'Password updated. You can log in now.' });
});

export const changePassword = wrap(async (req, res) => {
  const user = await User.findById(req.user._id).select('+password');
  if (!user || !(await bcrypt.compare(req.body.currentPassword, user.password))) fail(400, 'Current password is wrong');
  user.password = await bcrypt.hash(req.body.newPassword, 12);
  user.tokenVersion += 1;
  await user.save();
  res.json({ token: signToken(user) });
});
