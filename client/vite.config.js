import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, import.meta.dirname, 'VITE_').VITE_API_PROXY || 'http://localhost:4100'
  // Vercel sets this one by itself while it builds.
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:5180'
  return {
    plugins: [react(), tailwindcss(), { name: 'site-url', transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', site) }],
    server: {
      port: 5180, // own ports (5180, 4100), so other projects can run at the same time
      strictPort: true, // the API builds its links from CLIENT_URL=http://localhost:5180
      // Same origin as in production (Vercel rewrites /api to Render), so the login cookies just work.
      // Another API: VITE_API_PROXY in client/.env or in the shell.
      // /socket.io is only passed on here; in production the browser connects to the API itself (VITE_SOCKET_URL).
      proxy: { '/api': api, '/socket.io': { target: api, ws: true } },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.js',
      css: false,
      // A browser far away from the salon: a helper that uses the browser's timezone fails its test.
      env: { TZ: 'America/New_York' },
    },
  }
})
