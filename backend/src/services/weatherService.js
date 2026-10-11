import { HttpError, validationError } from '../lib/httpErrors.js';
import { logger } from '../lib/logger.js';
import { Checker } from '../lib/validation.js';
import { Setting } from '../models/index.js';

/**
 * Today's weather for Home, from Open-Meteo (open-meteo.com: free, no API key; its free tier is
 * for non-commercial use, up to 10,000 requests a day - HHESMS makes about 50). The server asks,
 * not the browsers: their security rules only let them reach this server, PCs without internet
 * still get it, and one answer (kept CACHE_MINUTES) serves everyone.
 *
 * Where: Settings › General › Weather - a place found by name (Open-Meteo's geocoding), kept as the
 * 'weather' Setting { name, latitude, longitude, timezone }. Without one, the card asks for it.
 */

const SETTINGS_ID = 'weather';
const CACHE_MINUTES = 30;
const TIMEOUT_MS = 8000;
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';

let cache = null; // { key, at, data }

/** The weather location, or null when none is set. */
export async function getWeatherSettings() {
  const doc = await Setting.findById(SETTINGS_ID).lean();
  const value = doc?.value;
  return value?.latitude !== undefined && value?.longitude !== undefined ? value : null;
}

/** PUT /settings/weather { name, latitude, longitude, timezone } - or { name: '' } to switch it off. */
export async function updateWeatherSettings(body = {}) {
  if (!body.name) {
    await Setting.deleteOne({ _id: SETTINGS_ID });
    cache = null;
    return null;
  }
  const check = new Checker();
  const value = {
    name: check.string(body.name, 'name', { required: true, max: 200 }),
    latitude: check.number(body.latitude, 'latitude', { required: true, min: -90, max: 90 }),
    longitude: check.number(body.longitude, 'longitude', { required: true, min: -180, max: 180 }),
    timezone: check.string(body.timezone, 'timezone', { max: 60 }),
  };
  check.done('Unable to save the weather location.');
  await Setting.updateOne({ _id: SETTINGS_ID }, { $set: { value } }, { upsert: true });
  cache = null;
  return value;
}

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

/** GET /weather/places?q= - places matching a name, for choosing the location. */
export async function searchPlaces(query) {
  const name = typeof query === 'string' ? query.trim() : '';
  if (name.length < 2) throw validationError({ q: 'Type at least 2 letters.' }, 'Unable to search.');
  let data;
  try {
    data = await getJson(`${GEOCODING_URL}?${new URLSearchParams({ name: name.slice(0, 100), count: '8', language: 'en', format: 'json' })}`);
  } catch (error) {
    throw new HttpError(502, 'WEATHER_UNAVAILABLE', `The weather service can't be reached from the server (${error.message}).`);
  }
  return (data.results ?? []).map((place) => ({
    name: [place.name, place.admin1, place.country].filter(Boolean).filter((part, i, all) => all.indexOf(part) === i).join(', '),
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: place.timezone ?? '',
  }));
}

/** Open-Meteo's answer, shaped for the card. Times are the place's own ('YYYY-MM-DDTHH:mm'). */
function shape(place, data) {
  const { current = {}, hourly = {}, daily = {} } = data;
  const today = (current.time ?? daily.time?.[0] ?? '').slice(0, 10);
  const tomorrow = daily.time?.[1];
  const hours = (hourly.time ?? [])
    .map((time, i) => ({
      time,
      temperature: hourly.temperature_2m?.[i] ?? null,
      code: hourly.weather_code?.[i] ?? null,
      rainChance: hourly.precipitation_probability?.[i] ?? null,
      isDay: hourly.is_day?.[i] === 1,
    }))
    // Today, and tomorrow until 06:00 (the night shift's end).
    .filter((h) => h.time.slice(0, 10) === today || (h.time.slice(0, 10) === tomorrow && h.time.slice(11) <= '06:00'));
  const day = (i) =>
    daily.time?.[i]
      ? {
          date: daily.time[i],
          code: daily.weather_code?.[i] ?? null,
          max: daily.temperature_2m_max?.[i] ?? null,
          min: daily.temperature_2m_min?.[i] ?? null,
          rainChance: daily.precipitation_probability_max?.[i] ?? null,
          sunrise: daily.sunrise?.[i] ?? null,
          sunset: daily.sunset?.[i] ?? null,
          uvIndex: daily.uv_index_max?.[i] ?? null,
        }
      : null;
  return {
    place: place.name,
    timezone: data.timezone ?? place.timezone ?? '',
    current: {
      time: current.time ?? null,
      temperature: current.temperature_2m ?? null,
      feelsLike: current.apparent_temperature ?? null,
      humidity: current.relative_humidity_2m ?? null,
      code: current.weather_code ?? null,
      isDay: current.is_day === 1,
      wind: current.wind_speed_10m ?? null,
      precipitation: current.precipitation ?? null,
    },
    today: day(0),
    tomorrow: day(1),
    hours,
  };
}

/**
 * GET /weather - { configured: false } without a location; otherwise today's weather, from the cache
 * when it's younger than CACHE_MINUTES. If Open-Meteo can't be reached, the last answer is given
 * again (`stale: true`), or { configured: true, unavailable: true, reason } when there's none.
 */
export async function getWeather({ now = Date.now() } = {}) {
  const place = await getWeatherSettings();
  if (!place) return { configured: false };
  const key = `${place.latitude},${place.longitude}`;
  if (cache?.key === key && now - cache.at < CACHE_MINUTES * 60_000) return { configured: true, ...cache.data, fetchedAt: new Date(cache.at).toISOString() };

  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,precipitation',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
    timezone: 'auto',
    forecast_days: '2',
  });
  try {
    const data = shape(place, await getJson(`${FORECAST_URL}?${params}`));
    cache = { key, at: now, data };
    return { configured: true, ...data, fetchedAt: new Date(now).toISOString() };
  } catch (error) {
    logger.warn(`Weather: Open-Meteo couldn't be reached (${error.message}).`);
    if (cache?.key === key) return { configured: true, ...cache.data, fetchedAt: new Date(cache.at).toISOString(), stale: true };
    return { configured: true, place: place.name, unavailable: true, reason: error.message };
  }
}

/** For tests: forget the cached answer. */
export const clearWeatherCache = () => {
  cache = null;
};
