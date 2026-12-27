import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { Notification, User } from '../models/index.js';
import { emitUser } from './socket.js';

const transport = env.smtp.host
  ? nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: { user: env.smtp.user, pass: env.smtp.pass } })
  : null;

export const delivery = { email: !!transport, sms: !!env.sms.url };

export async function sendMail(to, subject, text) {
  if (!transport) { if (!env.production) console.log(`[mail → ${to}] ${subject}: ${text}`); return; }
  try { await transport.sendMail({ from: env.smtp.from, to, subject, text }); } catch (e) { console.error('Mail failed:', e.message); }
}

export async function sendSms(to, message) {
  if (!env.sms.url) { if (!env.production) console.log(`[sms → ${to}] ${message}`); return; }
  try {
    await fetch(env.sms.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.sms.key}` }, body: JSON.stringify({ to, message }) });
  } catch (e) { console.error('SMS failed:', e.message); }
}

export async function notify(userId, title, message, notificationType = 'info', { email = false } = {}) {
  if (!userId) return;
  const n = await Notification.create({ userId, title, message, notificationType });
  emitUser(userId, 'notification', n);
  if (email) {
    const u = await User.findById(userId);
    if (u) sendMail(u.email, title, message);
  }
}
