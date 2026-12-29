/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API is proxied so the admin and API share an origin in dev (no CORS, token never leaves localhost).
const api = process.env.CALLMATE_API_URL ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.ADMIN_PORT ?? 5173),
    proxy: {
      '/admin': { target: api, changeOrigin: true },
      '/health': { target: api, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    unstubGlobals: true,
    restoreMocks: true,
    maxWorkers: 2,
    testTimeout: 15_000,
  },
});
