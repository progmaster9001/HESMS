import { config } from '../config/env.js';
import { departmentScope } from '../services/common.js';
import { importAccessDatabase } from '../services/accessImportService.js';
import * as attendance from '../services/attendanceService.js';

export const listAttendance = async (req, res) =>
  res.json({ data: await attendance.listAttendance(req.query, await departmentScope(req.user)) });

export const trackingSince = async (_req, res) => res.json({ data: await attendance.trackingSince() });
export const listUnmatched = async (_req, res) => res.json({ data: await attendance.listUnmatched() });

export const listDevices = async (_req, res) => res.json({ data: await attendance.listDevices(config.port) });
export const updateDevice = async (req, res) => res.json({ data: await attendance.updateDevice(req.params.id, req.body) });
export const requestFetch = async (req, res) => res.json({ data: await attendance.requestFetch(req.params.id, req.body) });
export const importDatabase = async (req, res) => res.json({ data: await importAccessDatabase(req.file, req.body) });
export const deleteDevice = async (req, res) => {
  await attendance.deleteDevice(req.params.id);
  res.status(204).end();
};
