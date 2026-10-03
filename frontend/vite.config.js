import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Bind to every network interface (not just localhost) so other devices on the same
    // Wi-Fi network can reach the dev server at http://<this-machine's-LAN-IP>:5173.
    host: true,
  },
})
