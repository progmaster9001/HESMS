/**
 * Where the API lives, from the Vite env (see .env.example / .env.development):
 *
 *   VITE_API_URL=http://localhost:5000/api   → the Express backend (development default)
 *   (unset)                                  → '/api' on the same origin as the frontend, e.g. when a
 *                                              reverse proxy serves both in production
 *
 * Nothing outside src/api/ should read this.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
