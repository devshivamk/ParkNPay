import { Server } from 'socket.io';
import { env } from '../config/env.js';

let io;
export function initSocket(server, resolveToken) {
  io = new Server(server, { cors: { origin: env.clientUrl } });
  io.on('connection', async (socket) => {
    try {
      const user = socket.handshake.auth?.token && await resolveToken(socket.handshake.auth.token);
      if (user) socket.join(`user:${user._id}`);
    } catch { /* anonymous visitors still get availability updates */ }
    socket.on('watch', (id) => typeof id === 'string' && socket.join(`loc:${id}`));
    socket.on('unwatch', (id) => typeof id === 'string' && socket.leave(`loc:${id}`));
  });
  return io;
}
export const emitUser = (id, event, data) => io?.to(`user:${id}`).emit(event, data);
export const emitAvailability = (locationId) => io?.to(`loc:${locationId}`).emit('availability', { locationId: String(locationId) });
