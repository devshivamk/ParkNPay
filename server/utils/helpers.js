import crypto from 'node:crypto';

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new AppError(status, message); };
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const code = (prefix) => `${prefix}${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
export const token = (n = 16) => crypto.randomBytes(n).toString('hex');
export const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
export const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const rx = (s) => new RegExp(escapeRegex(s), 'i');
export const str = (v) => (typeof v === 'string' ? v.trim() : '');
