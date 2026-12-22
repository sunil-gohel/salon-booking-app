import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true, // the API builds its links from CLIENT_URL=http://localhost:5173
    // Same origin as in production (Vercel rewrites /api to Render), so the login cookies just work.
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    css: false,
    // A browser far away from the salon: a helper that uses the browser's timezone fails its test.
    env: { TZ: 'America/New_York' },
  },
})
