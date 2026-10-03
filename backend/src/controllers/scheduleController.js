import { departmentScope } from '../services/common.js';
import * as schedules from '../services/scheduleService.js';

export const listSchedules = async (req, res) => res.json({ data: await schedules.listSchedules(req.query) });
export const getSchedule = async (req, res) => res.json({ data: await schedules.getSchedule(req.params.id) });

export const createSchedule = async (req, res) =>
  res.status(201).json({ data: await schedules.createSchedule(req.body, await departmentScope(req.user)) });

export const saveScheduleShifts = async (req, res) =>
  res.json({ data: await schedules.saveScheduleShifts(req.params.id, req.body, await departmentScope(req.user)) });

export const deleteSchedule = async (req, res) => {
  await schedules.deleteSchedule(req.params.id, await departmentScope(req.user));
  res.status(204).end();
};

export const listShifts = async (req, res) => res.json({ data: await schedules.listShifts(req.query) });

export const listPresets = async (_req, res) => res.json({ data: await schedules.listPresets() });
export const createPreset = async (req, res) =>
  res.status(201).json({ data: await schedules.createPreset(req.body, await departmentScope(req.user)) });
export const updatePreset = async (req, res) =>
  res.json({ data: await schedules.updatePreset(req.params.id, req.body, await departmentScope(req.user)) });
export const deletePreset = async (req, res) => {
  await schedules.deletePreset(req.params.id, await departmentScope(req.user));
  res.status(204).end();
};
