import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // The app's version (package.json), shown under the sidebar's logo (constants/brand.js), and the
  // day it was built (MM/DD/YYYY), both on the printed schedule.
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
  const today = new Date()
  const buildDate = [today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).concat(today.getFullYear()).join('/')

  return {
    plugins: [react()],
    define: {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
      'import.meta.env.VITE_BUILD_DATE': JSON.stringify(buildDate),
    },
    // A second dev server on this folder (e.g. a test one on another port) can keep its own
    // dependency cache (VITE_CACHE_DIR), so it never rewrites the one the main dev server is using.
    ...(env.VITE_CACHE_DIR ? { cacheDir: env.VITE_CACHE_DIR } : {}),
    // Windows 7 computers can't run a browser newer than Chrome / Edge 109 (or Firefox 115 ESR):
    // the build is written for those too. (color-mix() is handled in postcss.config.cjs.)
    build: {
      target: ['chrome109', 'edge109', 'firefox115', 'safari15'],
    },
    server: {
      // Bind to every network interface (not just localhost) so other devices on the same
      // Wi-Fi network can reach the dev server at http://<this-machine's-LAN-IP>:5173.
      host: true,
      // Vite answers only localhost and IP addresses unless told otherwise. Also answer Tailscale's
      // MagicDNS names (any *.ts.net, e.g. http://devpc.tail1234.ts.net:5173, or `tailscale serve`'s
      // https:// one), plus any short names listed in DEV_ALLOWED_HOSTS (comma-separated, e.g.
      // DEV_ALLOWED_HOSTS=devpc in .env.development.local) — see README › Running it from anywhere.
      allowedHosts: [
        '.ts.net',
        ...(env.DEV_ALLOWED_HOSTS || '').split(',').map((name) => name.trim()).filter(Boolean),
      ],
      // The app calls the API at the relative path /api (see .env.development), and the dev server
      // forwards those requests to the backend. A phone on the Wi-Fi therefore only needs to reach
      // this port: no "localhost" that would point at the phone itself, no CORS, and the session
      // cookie belongs to the same address as the page.
      proxy: {
        '/api': {
          target: env.DEV_API_PROXY_TARGET || 'http://localhost:5000',
          xfwd: true, // pass the real client address along as X-Forwarded-For
        },
      },
    },
  }
})
