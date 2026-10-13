import { config } from '../config/env.js';
import { departmentScope } from '../services/common.js';
import { importAccessDatabase } from '../services/accessImportService.js';
import * as attendance from '../services/attendanceService.js';

export const listAttendance = async (req, res) =>
  res.json({ data: await attendance.listAttendance(req.query, await departmentScope(req.user)) });

export const clockTimes = async (req, res) =>
  res.json({ data: await attendance.clockTimes(req.query, await departmentScope(req.user)) });
export const trackingSince = async (_req, res) => res.json({ data: await attendance.trackingSince() });

/** A shift's missing clock-in / clock-out recorded by hand (see attendanceService.fixPunch). */
export const fixPunch = async (req, res) =>
  res.status(201).json({ data: await attendance.fixPunch(req.body, await departmentScope(req.user), req.user) });
export const undoFix = async (req, res) => {
  await attendance.undoFix(req.params.punchId, await departmentScope(req.user), req.user);
  res.status(204).end();
};
export const listUnmatched = async (_req, res) => res.json({ data: await attendance.listUnmatched() });
export const listRecentPunches = async (req, res) =>
  res.json({ data: await attendance.listRecentPunches(await departmentScope(req.user)) });

export const listDevices = async (_req, res) => res.json({ data: await attendance.listDevices(config.port) });
export const updateDevice = async (req, res) => res.json({ data: await attendance.updateDevice(req.params.id, req.body) });
export const requestFetch = async (req, res) => res.json({ data: await attendance.requestFetch(req.params.id, req.body) });
export const importDatabase = async (req, res) => res.json({ data: await importAccessDatabase(req.file, req.body) });
export const deleteDevice = async (req, res) => {
  await attendance.deleteDevice(req.params.id);
  res.status(204).end();
};
