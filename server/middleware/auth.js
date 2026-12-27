import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, Staff } from '../models/index.js';
import { fail, wrap } from '../utils/helpers.js';

export const signToken = (account, kind = 'user') =>
  jwt.sign({ id: account._id, kind, v: account.tokenVersion || 0 }, env.jwtSecret, { expiresIn: env.jwtExpires });

export async function resolveToken(raw) {
  const payload = jwt.verify(raw, env.jwtSecret);
  if (payload.kind === 'staff') {
    const s = await Staff.findById(payload.id);
    if (!s || !s.isActive) return null;
    const owner = await User.findById(s.ownerId);
    if (!owner || owner.isBlocked) return null;
    return Object.assign(s.toObject(), { role: 'staff' });
  }
  const u = await User.findById(payload.id);
  if (!u || u.isBlocked || u.tokenVersion !== payload.v) return null;
  return u.toObject();
}

const read = async (req) => {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  try { return await resolveToken(h.slice(7)); } catch { return null; }
};

export const auth = (...roles) => wrap(async (req, res, next) => {
  req.user = await read(req);
  if (!req.user) fail(401, 'Please log in to continue');
  if (roles.length && !roles.includes(req.user.role)) fail(403, 'You do not have access to this');
  next();
});

export const optionalAuth = wrap(async (req, res, next) => { req.user = await read(req); next(); });
