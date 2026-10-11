/**
 * The app's own name and logo, as files (not Settings): shown on the sign-in page. To rebrand, edit
 * APP_NAME here and replace public/brand/logo.svg (or point LOGO_URL at another file in public/),
 * then rebuild (`npm run build`).
 *
 * Settings > General's logo and label still brand the sidebar once someone is signed in.
 */
export const APP_NAME = 'HHESMS';

/** Served from public/ as is — a square image (SVG, PNG…). */
export const LOGO_URL = '/brand/logo.svg';

/** The version being run (frontend/package.json, raised with each release - UPDATING.md). */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '';
