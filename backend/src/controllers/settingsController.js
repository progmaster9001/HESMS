import * as settings from '../services/settingsService.js';

export const getPolicy = async (_req, res) => res.json({ data: await settings.getSettings('policy') });
export const updatePolicy = async (req, res) => res.json({ data: await settings.updatePolicy(req.body) });

export const getBranding = async (_req, res) => res.json({ data: await settings.getSettings('branding') });
export const updateBranding = async (req, res) => res.json({ data: await settings.updateBranding(req.body) });

export const getPrint = async (_req, res) => res.json({ data: await settings.getSettings('print') });
export const updatePrint = async (req, res) => res.json({ data: await settings.updatePrint(req.body) });
