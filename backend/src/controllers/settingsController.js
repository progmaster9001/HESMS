import { notFound } from '../lib/httpErrors.js';
import * as settings from '../services/settingsService.js';

export const getPolicy = async (_req, res) => res.json({ data: await settings.getSettings('policy') });
export const updatePolicy = async (req, res) => res.json({ data: await settings.updatePolicy(req.body) });

export const getBranding = async (_req, res) => res.json({ data: await settings.getBranding() });

/** The setup's sidebar logo (public, like the branding): kept by browsers, its address changes with it. */
export const getBrandingLogo = async (_req, res) => {
  const logo = await settings.brandingLogo();
  if (!logo) throw notFound('No logo has been set.');
  res.set({
    'Content-Type': logo.type,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    // An SVG opened on its own can't run anything.
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
  });
  res.sendFile(logo.file);
};

export const getPrint = async (_req, res) => res.json({ data: await settings.getSettings('print') });
export const updatePrint = async (req, res) => res.json({ data: await settings.updatePrint(req.body) });
