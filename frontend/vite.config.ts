import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// In development the API runs on :3000 and the browser talks to it through this proxy, so there is no CORS to set up.
// In production a reverse proxy serves the built files and forwards /v1 to the API the same way.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/v1': { target: process.env.VITE_DEV_API ?? 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Node's fetch needs an absolute URL; the tests intercept it with MSW.
    env: { VITE_API_URL: 'http://api.test/v1' },
  },
})
