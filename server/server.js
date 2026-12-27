import { env } from './config/env.js';
import http from 'node:http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { initSocket } from './services/socket.js';
import { resolveToken } from './middleware/auth.js';
import { sweep } from './services/booking.js';

await connectDB();
const server = http.createServer(app);
initSocket(server, resolveToken);
setInterval(() => sweep().catch((e) => console.error('Sweep failed', e)), 60000);
server.listen(env.port, () => console.log(`ParkNPay API on http://localhost:${env.port}`));
