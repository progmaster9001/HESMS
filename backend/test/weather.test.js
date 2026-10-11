import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import { startTestApp } from './helpers.js';

const { clearWeatherCache } = await import('../src/services/weatherService.js');

let ctx;
let admin;

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  clearWeatherCache();
  admin = await ctx.signIn();
});
afterEach(() => mock.restoreAll());

/** What Open-Meteo answers (shortened to a few hours). */
const forecast = {
  timezone: 'Asia/Manila',
  current: { time: '2026-10-11T14:15', temperature_2m: 31.4, apparent_temperature: 36.2, relative_humidity_2m: 70, weather_code: 2, is_day: 1, wind_speed_10m: 12.5, precipitation: 0 },
  hourly: {
    time: ['2026-10-11T00:00', '2026-10-11T14:00', '2026-10-11T23:00', '2026-10-12T05:00', '2026-10-12T09:00'],
    temperature_2m: [26, 31, 27, 25, 29],
    weather_code: [1, 2, 61, 3, 0],
    precipitation_probability: [5, 20, 70, 30, 0],
    is_day: [0, 1, 0, 0, 1],
  },
  daily: {
    time: ['2026-10-11', '2026-10-12'],
    weather_code: [61, 3],
    temperature_2m_max: [32, 31],
    temperature_2m_min: [25, 24],
    precipitation_probability_max: [70, 30],
    sunrise: ['2026-10-11T05:44', '2026-10-12T05:44'],
    sunset: ['2026-10-11T17:41', '2026-10-12T17:40'],
    uv_index_max: [9.1, 8.7],
  },
};

/** Open-Meteo stood in by `answer(url)`; returns the URLs asked. */
function openMeteo(answer) {
  const asked = [];
  mock.method(globalThis, 'fetch', async (url) => {
    asked.push(String(url));
    const body = await answer(String(url));
    return { ok: true, status: 200, json: async () => body };
  });
  return asked;
}

const iloilo = { name: 'Iloilo City, Western Visayas, Philippines', latitude: 10.7, longitude: 122.56, timezone: 'Asia/Manila' };

describe('weather', () => {
  it('asks for a location first, then gives today\'s weather - fetched once, then from the cache', async () => {
    assert.deepEqual((await admin.get('/api/weather').expect(200)).body.data, { configured: false });
    await admin.put('/api/settings/weather').send(iloilo).expect(200);

    const asked = openMeteo(() => forecast);
    const weather = (await admin.get('/api/weather').expect(200)).body.data;
    assert.equal(asked.length, 1);
    assert.match(asked[0], /latitude=10\.7&longitude=122\.56/);
    assert.equal(weather.place, iloilo.name);
    assert.deepEqual(weather.current, { time: '2026-10-11T14:15', temperature: 31.4, feelsLike: 36.2, humidity: 70, code: 2, isDay: true, wind: 12.5, precipitation: 0 });
    assert.deepEqual([weather.today.max, weather.today.min, weather.today.sunrise, weather.today.sunset], [32, 25, '2026-10-11T05:44', '2026-10-11T17:41']);
    // Today's hours, and tomorrow's up to 06:00 (the night shift's end).
    assert.deepEqual(weather.hours.map((h) => h.time), ['2026-10-11T00:00', '2026-10-11T14:00', '2026-10-11T23:00', '2026-10-12T05:00']);

    await admin.get('/api/weather').expect(200);
    assert.equal(asked.length, 1); // cached
  });

  it('gives the last answer again when Open-Meteo is out of reach, or says it is unavailable', async () => {
    await admin.put('/api/settings/weather').send(iloilo).expect(200);
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('getaddrinfo ENOTFOUND api.open-meteo.com');
    });
    const none = (await admin.get('/api/weather').expect(200)).body.data;
    assert.equal(none.unavailable, true);
    assert.match(none.reason, /ENOTFOUND/);

    // Once it has answered: past the cache's 30 minutes and out of reach, that answer again.
    const { getWeather } = await import('../src/services/weatherService.js');
    mock.restoreAll();
    openMeteo(() => forecast);
    await getWeather({ now: 1_000 });
    mock.restoreAll();
    mock.method(globalThis, 'fetch', async () => {
      throw new Error('timeout');
    });
    const again = await getWeather({ now: 1_000 + 31 * 60_000 });
    assert.equal(again.stale, true);
    assert.equal(again.current.temperature, 31.4);
  });

  it('finds places by name, for the setting', async () => {
    const asked = openMeteo(() => ({ results: [{ name: 'Iloilo City', admin1: 'Western Visayas', country: 'Philippines', latitude: 10.7, longitude: 122.56, timezone: 'Asia/Manila' }] }));
    const places = (await admin.get('/api/weather/places?q=Iloilo').expect(200)).body.data;
    assert.deepEqual(places, [iloilo]);
    assert.match(asked[0], /geocoding-api\.open-meteo\.com.*name=Iloilo/);
    await admin.get('/api/weather/places?q=I').expect(422);
  });

  it('checks the location, and switches off with an empty name', async () => {
    const bad = await admin.put('/api/settings/weather').send({ name: 'Nowhere', latitude: 200, longitude: 'x' }).expect(422);
    assert.ok(bad.body.error.fields.latitude && bad.body.error.fields.longitude);
    await admin.put('/api/settings/weather').send(iloilo).expect(200);
    assert.equal((await admin.get('/api/settings/weather').expect(200)).body.data.name, iloilo.name);
    await admin.put('/api/settings/weather').send({ name: '' }).expect(200);
    assert.equal((await admin.get('/api/settings/weather').expect(200)).body.data, null);
  });

  it('follows the access matrix: Home › Weather to see it, Settings edit to set it', async () => {
    const user = await ctx.signIn('user');
    await user.get('/api/weather').expect(403);
    await user.put('/api/settings/weather').send(iloilo).expect(403);
    const matrix = (await admin.get('/api/access-matrix')).body.data;
    matrix.User = { ...matrix.User, homeWeather: { view: true } };
    await admin.put('/api/access-matrix').send({ matrix }).expect(200);
    await user.get('/api/weather').expect(200);
  });
});
