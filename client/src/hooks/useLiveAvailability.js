import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

/** Calls onChange whenever slot availability changes at any of the given locations. */
export default function useLiveAvailability(ids, onChange) {
  const { socket } = useAuth();
  const key = ids.filter(Boolean).join(',');
  useEffect(() => {
    if (!socket || !key) return undefined;
    const list = key.split(',');
    const watch = () => list.forEach((id) => socket.emit('watch', id));
    watch();
    socket.on('connect', watch);
    socket.on('availability', onChange);
    return () => {
      list.forEach((id) => socket.emit('unwatch', id));
      socket.off('connect', watch);
      socket.off('availability', onChange);
    };
  }, [socket, key, onChange]);
}
