import { env } from './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import routes from './routes/index.js';
import { webhook } from './controllers/payments.js';
import { publicDir } from './middleware/upload.js';

const app = express();
if (env.production) app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(cors({ origin: env.clientUrl }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('tiny'));
// Razorpay signs the raw bytes, so this route must run before the JSON parser.
app.post('/api/payments/webhook', express.raw({ type: '*/*', limit: '1mb' }), webhook);
app.use(express.json({ limit: '200kb' }));
app.use('/api', rateLimit({ windowMs: 60000, limit: env.production ? 300 : 3000, standardHeaders: true, legacyHeaders: false }));
app.use('/uploads', express.static(publicDir));
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api', routes);
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// Single-server option: serve the built React app if it exists.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  if (err.code === 11000) { status = 409; message = 'That already exists'; }
  else if (err.name === 'ValidationError' || err.name === 'CastError') { status = 400; message = 'Please check the values you entered'; }
  else if (err.name === 'MulterError') { status = 400; message = 'File too large or too many files (5 MB each)'; }
  if (status >= 500) { console.error(err); if (status === 500) message = 'Something went wrong'; }
  res.status(status).json({ message });
});

export default app;
