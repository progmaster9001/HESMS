/**
 * Open-Meteo's weather codes (the WMO's), as words and the kind of icon/sky they get:
 * clear · partly · cloudy · fog · drizzle · rain · heavy · storm · snow.
 */
const CODES = {
  0: ['Clear sky', 'clear'],
  1: ['Mainly clear', 'clear'],
  2: ['Partly cloudy', 'partly'],
  3: ['Overcast', 'cloudy'],
  45: ['Fog', 'fog'],
  48: ['Freezing fog', 'fog'],
  51: ['Light drizzle', 'drizzle'],
  53: ['Drizzle', 'drizzle'],
  55: ['Heavy drizzle', 'drizzle'],
  56: ['Freezing drizzle', 'drizzle'],
  57: ['Freezing drizzle', 'drizzle'],
  61: ['Light rain', 'rain'],
  63: ['Rain', 'rain'],
  65: ['Heavy rain', 'heavy'],
  66: ['Freezing rain', 'rain'],
  67: ['Freezing rain', 'heavy'],
  71: ['Light snow', 'snow'],
  73: ['Snow', 'snow'],
  75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'],
  81: ['Showers', 'rain'],
  82: ['Heavy showers', 'heavy'],
  85: ['Snow showers', 'snow'],
  86: ['Snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'],
  96: ['Thunderstorm with hail', 'storm'],
  99: ['Thunderstorm with hail', 'storm'],
};

/** { label, kind } for a code; unknown codes read as cloudy. */
export function describeWeather(code) {
  const [label, kind] = CODES[code] ?? ['Cloudy', 'cloudy'];
  return { label, kind };
}

/** Kinds that cover the sky with cloud, and those with rain falling (the Duties today sky shows both). */
export const CLOUDY_KINDS = new Set(['cloudy', 'fog', 'drizzle', 'rain', 'heavy', 'storm', 'snow']);
export const RAINY_KINDS = new Set(['drizzle', 'rain', 'heavy', 'storm']);

/** 'YYYY-MM-DDTHH:mm' → minutes since that day's midnight. */
export const minutesOfTime = (dateTime) => {
  const hm = (dateTime ?? '').slice(11, 16);
  if (!/^\d{2}:\d{2}$/.test(hm)) return null;
  return Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
};

/** 'YYYY-MM-DDTHH:mm' → '5:44 AM' (the time as written, not converted). */
export const clockLabel = (dateTime) => {
  const minutes = minutesOfTime(dateTime);
  if (minutes === null) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
