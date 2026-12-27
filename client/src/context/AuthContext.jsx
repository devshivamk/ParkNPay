import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken, ORIGIN } from '../services/api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export const homeFor = (role) => ({ customer: '/customer', owner: '/owner', admin: '/admin', staff: '/staff' }[role] || '/');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    if (!getToken()) return;
    api.get('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const s = io(ORIGIN || undefined, { auth: { token: getToken() } });
    setSocket(s);
    return () => s.disconnect();
  }, [user?._id]);

  const signIn = ({ token, user: u }) => { setToken(token); setUser(u); };
  const logout = async () => { await api.post('/auth/logout').catch(() => {}); setToken(null); setUser(null); };

  return <AuthContext.Provider value={{ user, setUser, signIn, logout, loading, socket }}>{children}</AuthContext.Provider>;
}
