import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180, // own ports (5180, 4100), so other projects can run at the same time
    strictPort: true, // the API builds its links from CLIENT_URL=http://localhost:5180
    // Same origin as in production (Vercel rewrites /api to Render), so the login cookies just work.
    // Another API: VITE_API_PROXY in client/.env or in the shell.
    proxy: { '/api': loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_PROXY || 'http://localhost:4100' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: false,
    // A browser far away from the salon: a helper that uses the browser's timezone fails its test.
    env: { TZ: 'America/New_York' },
  },
}))
