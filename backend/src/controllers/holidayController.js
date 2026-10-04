import * as holidays from '../services/holidayService.js';

export const listHolidays = async (req, res) => res.json({ data: await holidays.listHolidays(req.query) });
export const createHoliday = async (req, res) => res.status(201).json({ data: await holidays.createHoliday(req.body) });
export const updateHoliday = async (req, res) => res.json({ data: await holidays.updateHoliday(req.params.id, req.body) });
export const deleteHoliday = async (req, res) => {
  await holidays.deleteHoliday(req.params.id);
  res.status(204).end();
};
