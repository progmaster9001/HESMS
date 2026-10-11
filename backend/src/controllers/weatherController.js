import * as weather from '../services/weatherService.js';

export const getWeather = async (_req, res) => res.json({ data: await weather.getWeather() });
export const searchPlaces = async (req, res) => res.json({ data: await weather.searchPlaces(req.query.q) });
export const getWeatherSettings = async (_req, res) => res.json({ data: await weather.getWeatherSettings() });
export const updateWeatherSettings = async (req, res) => res.json({ data: await weather.updateWeatherSettings(req.body) });
