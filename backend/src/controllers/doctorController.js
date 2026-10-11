import * as doctors from '../services/doctorService.js';

export const getDirectory = async (_req, res) => res.json({ data: await doctors.getDirectory() });
export const createDoctor = async (req, res) => res.status(201).json({ data: await doctors.createDoctor(req.body) });
export const updateDoctor = async (req, res) => res.json({ data: await doctors.updateDoctor(req.params.id, req.body) });
export const deleteDoctor = async (req, res) => {
  await doctors.deleteDoctor(req.params.id);
  res.status(204).end();
};
export const createCredential = async (req, res) => res.status(201).json({ data: await doctors.createCredential(req.params.id, req.body) });
export const updateCredential = async (req, res) => res.json({ data: await doctors.updateCredential(req.params.id, req.body) });
export const deleteCredential = async (req, res) => {
  await doctors.deleteCredential(req.params.id);
  res.status(204).end();
};
export const updateSettings = async (req, res) => res.json({ data: await doctors.updateSettings(req.body) });
export const importDoctors = async (req, res) => res.json({ data: await doctors.importDoctors(req.body) });
