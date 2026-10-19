import { departmentScope } from '../services/common.js';
import * as schedules from '../services/scheduleService.js';

// Reads are narrowed to the user's departments when they're limited (scope from the session).

export const listSchedules = async (req, res) =>
  res.json({ data: await schedules.listSchedules(req.query, await departmentScope(req.user)) });
export const getSchedule = async (req, res) =>
  res.json({ data: await schedules.readSchedule(req.params.id, await departmentScope(req.user)) });

export const listScheduleVersions = async (req, res) =>
  res.json({ data: await schedules.listScheduleVersions(req.params.id, await departmentScope(req.user)) });
export const getScheduleVersion = async (req, res) =>
  res.json({ data: await schedules.readScheduleVersion(req.params.id, req.params.versionId, await departmentScope(req.user)) });

export const createSchedule = async (req, res) =>
  res.status(201).json({ data: await schedules.createSchedule(req.body, await departmentScope(req.user), req.user) });

export const updateSchedule = async (req, res) =>
  res.json({ data: await schedules.updateSchedule(req.params.id, req.body, await departmentScope(req.user), req.user) });

export const saveScheduleShifts = async (req, res) =>
  res.json({ data: await schedules.saveScheduleShifts(req.params.id, req.body, await departmentScope(req.user), req.user) });

export const deleteSchedule = async (req, res) => {
  await schedules.deleteSchedule(req.params.id, await departmentScope(req.user), req.user);
  res.status(204).end();
};

export const listShifts = async (req, res) =>
  res.json({ data: await schedules.listShifts(req.query, await departmentScope(req.user)) });

export const listPresets = async (req, res) => res.json({ data: await schedules.listPresets(await departmentScope(req.user)) });
export const createPreset = async (req, res) =>
  res.status(201).json({ data: await schedules.createPreset(req.body, await departmentScope(req.user)) });
export const updatePreset = async (req, res) =>
  res.json({ data: await schedules.updatePreset(req.params.id, req.body, await departmentScope(req.user)) });
export const deletePreset = async (req, res) => {
  await schedules.deletePreset(req.params.id, await departmentScope(req.user));
  res.status(204).end();
};
