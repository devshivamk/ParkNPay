import 'dotenv/config';
import crypto from 'node:crypto';

// All pricing rules (weekends, peak hours, holidays) are evaluated in Indian time.
process.env.TZ = process.env.TZ || 'Asia/Kolkata';

const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('Set a strong JWT_SECRET before running in production');
}

export const env = {
  production,
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/parknpay',
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  jwtExpires: process.env.JWT_EXPIRES || '7d',
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  allowMockPayments: process.env.ALLOW_MOCK_PAYMENTS === 'true',
  showDevOtp: !production && process.env.SHOW_DEV_OTP === 'true',
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || 'ParkNPay <no-reply@parknpay.local>',
  },
  sms: { url: process.env.SMS_API_URL, key: process.env.SMS_API_KEY },
};
