import axios from 'axios';

export const ORIGIN = import.meta.env.VITE_API_URL || '';
export const api = axios.create({ baseURL: `${ORIGIN}/api` });

export const getToken = () => { try { return localStorage.getItem('pnp_token'); } catch { return null; } };
export const setToken = (t) => { try { if (t) localStorage.setItem('pnp_token', t); else localStorage.removeItem('pnp_token'); } catch { /* private mode */ } };

api.interceptors.request.use((config) => {
  const t = getToken();
  if (t) config.headers.Authorization = `Bearer ${t}`;
  return config;
});
api.interceptors.response.use((r) => r.data, (error) => {
  if (error.response?.status === 401 && getToken() && !error.config.url.startsWith('/auth/login')) {
    setToken(null);
    window.location.assign('/login');
  }
  return Promise.reject(new Error(error.response?.data?.message || 'Cannot reach the server'));
});

export const asset = (url) => (url?.startsWith('/uploads') ? ORIGIN + url : url || '/img/garage1.svg');

export async function openDocument(name) {
  const blob = await api.get(`/documents/${name}`, { responseType: 'blob' });
  window.open(URL.createObjectURL(blob), '_blank');
}
export function uploadFiles(url, field, files) {
  const form = new FormData();
  [...files].forEach((f) => form.append(field, f));
  return api.post(url, form);
}
