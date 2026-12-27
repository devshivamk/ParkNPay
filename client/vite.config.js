import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = 'http://localhost:5000';
const proxy = { '/api': api, '/uploads': api, '/socket.io': { target: api, ws: true } };
export default defineConfig({ plugins: [react()], server: { port: 5173, proxy }, preview: { port: 5173, proxy } });
