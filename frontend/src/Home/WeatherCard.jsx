import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Skeleton, Text } from '@mantine/core';
import HomeCard, { EmptyNote } from './HomeCard';
import WeatherIcon from './weather/WeatherIcon';
import { clockLabel, describeWeather } from './weather/weatherCodes';
import classes from './weather/Weather.module.css';

const pad = (n) => String(n).padStart(2, '0');
/** The hour `now` is in, written the way Open-Meteo writes its hours: 'YYYY-MM-DDTHH'. */
const hourKeyOf = (now) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}`;
const round = (n) => (n === null || n === undefined ? '–' : Math.round(n));

/** One line on the rest of today's rain, from the hourly forecast. */
function rainOutlook(hours, nowKey) {
  const today = nowKey.slice(0, 10);
  const ahead = hours.filter((h) => h.time.slice(0, 13) >= nowKey && h.time.startsWith(today));
  if (ahead.length === 0) return null;
  const wet = ahead.find((h) => (h.rainChance ?? 0) >= 50);
  if (wet) return wet.time.slice(0, 13) === nowKey ? 'Rain likely now' : `Rain likely from ${clockLabel(wet.time)}`;
  return Math.max(...ahead.map((h) => h.rainChance ?? 0)) < 20 ? 'Dry for the rest of the day' : 'Low chance of rain';
}

/**
 * Today's weather at the place set in Settings › General (from Open-Meteo, through the server):
 * now, today's high/low, rain and sun times, and hour by hour to tomorrow morning.
 *
 *   <WeatherCard weather={weather} now={now} canSetUp={settingsCan.edit} [bare] />
 *
 * `weather` is null while loading; see api/weather.js for its shape. `bare`: without the card (Home's
 * header shows it in a popover), the place on top.
 */
export default function WeatherCard({ weather, now, canSetUp, bare = false }) {
  const Shell = bare ? BareShell : HomeCard;
  const stripRef = useRef(null);
  const nowKey = hourKeyOf(now);

  // Scroll the hour strip so the current hour is near its left edge (sideways only - never the page).
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const current = strip?.querySelector('[data-now]');
    if (strip && current) strip.scrollLeft = Math.max(0, current.offsetLeft - 64);
  }, [nowKey, weather?.fetchedAt]);

  if (!weather) {
    return (
      <Shell title="Weather">
        <Skeleton height={56} radius="md" />
        <Skeleton height={72} radius="md" />
      </Shell>
    );
  }

  if (!weather.configured) {
    return (
      <Shell title="Weather">
        <EmptyNote>
          No location set.{' '}
          {canSetUp && (
            <Anchor component={Link} to="/settings" size="sm">
              Set it in Settings › General
            </Anchor>
          )}
        </EmptyNote>
      </Shell>
    );
  }

  if (weather.unavailable) {
    return (
      <Shell title="Weather" subtitle={weather.place}>
        <EmptyNote>Weather unavailable: {weather.reason}</EmptyNote>
      </Shell>
    );
  }

  const { current, today, hours = [] } = weather;
  const { label } = describeWeather(current.code);
  const outlook = rainOutlook(hours, nowKey);
  const updated = new Date(weather.fetchedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  return (
    <Shell title="Weather" subtitle={weather.place}>
      <div className={classes.now}>
        <div className={classes.nowMain}>
          <WeatherIcon code={current.code} isDay={current.isDay} size={56} />
          <div>
            <div className={classes.temperature}>{round(current.temperature)}°</div>
          </div>
          <div>
            <div className={classes.condition}>{label}</div>
            <div className={classes.details}>
              Feels {round(current.feelsLike)}° · Humidity {round(current.humidity)}% · Wind {round(current.wind)} km/h
            </div>
            {outlook && <div className={classes.details}>{outlook}</div>}
          </div>
        </div>
        <dl className={classes.facts}>
          <dt>High / low</dt>
          <dd>
            {round(today.max)}° / {round(today.min)}°
          </dd>
          <dt>Rain chance</dt>
          <dd>{round(today.rainChance)}%</dd>
          <dt>Sunrise · sunset</dt>
          <dd>
            {clockLabel(today.sunrise)} · {clockLabel(today.sunset)}
          </dd>
        </dl>
      </div>

      {hours.length > 0 && (
        <div className={classes.hours} ref={stripRef}>
          {hours.map((hour) => {
            const key = hour.time.slice(0, 13);
            const isNow = key === nowKey;
            return (
              <div key={hour.time} className={classes.hour} data-now={isNow || undefined} data-past={key < nowKey || undefined}>
                <span className={classes.hourTime}>{isNow ? 'Now' : clockLabel(hour.time).replace(':00', '')}</span>
                <WeatherIcon code={hour.code} isDay={hour.isDay} size={24} />
                <span className={classes.hourTemp}>{round(hour.temperature)}°</span>
                <span className={classes.hourRain}>{(hour.rainChance ?? 0) >= 20 ? `${hour.rainChance}%` : ''}</span>
              </div>
            );
          })}
        </div>
      )}

      <Text className={classes.source}>
        <Anchor href="https://open-meteo.com/" target="_blank" rel="noreferrer" inherit c="dimmed">
          Open-Meteo
        </Anchor>{' '}
        · updated {updated}
        {weather.stale && ' · offline, showing the last forecast'}
      </Text>
    </Shell>
  );
}

/** The forecast without its card: the place, then the rest. */
function BareShell({ subtitle, children }) {
  return (
    <div className={classes.bare}>
      {subtitle && (
        <Text size="sm" fw={600}>
          {subtitle}
        </Text>
      )}
      {children}
    </div>
  );
}
