import { apiClient } from './client';

const unwrap = (body) => body.data;

/**
 * Today's weather (the server asks Open-Meteo and keeps the answer 30 minutes):
 * { configured: false } | { configured, place, timezone, current: { time, temperature, feelsLike, humidity,
 * code, isDay, wind, precipitation }, today: { date, code, max, min, rainChance, sunrise, sunset, uvIndex },
 * tomorrow, hours: [{ time, temperature, code, rainChance, isDay }], fetchedAt, stale? } | { configured, place,
 * unavailable: true, reason }. Times are the place's own: 'YYYY-MM-DDTHH:mm'.
 */
export const getWeather = () => apiClient.get('/weather').then(unwrap);

/** The weather location { name, latitude, longitude, timezone }, or null. */
export const getWeatherSettings = () => apiClient.get('/settings/weather').then(unwrap);
/** Saves the location; { name: '' } switches the weather off. */
export const saveWeatherSettings = (place) => apiClient.put('/settings/weather', place).then(unwrap);
/** Places matching a name: [{ name, latitude, longitude, timezone }]. */
export const searchWeatherPlaces = (q) => apiClient.get('/weather/places', { params: { q } }).then(unwrap);
