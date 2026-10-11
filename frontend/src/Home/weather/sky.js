import { minutesOfTime } from './weatherCodes';

/**
 * The time of day for the Duties today card's sky: dawn, morning, noon, afternoon, dusk or night -
 * around the day's real sunrise and sunset when the weather knows them, otherwise 6:00 and 18:00:
 *
 *   dawn        from 50 min before sunrise to 40 min after
 *   morning     until 11:00
 *   noon        11:00 - 13:00
 *   afternoon   until an hour before sunset
 *   dusk        from an hour before sunset to 40 min after
 *   night       the rest
 */
export const PHASES = {
  dawn: 'Dawn',
  morning: 'Morning',
  noon: 'Noon',
  afternoon: 'Afternoon',
  dusk: 'Dusk',
  night: 'Night',
};

const DAY = 24 * 60;

export function skyOf(now, { sunrise, sunset } = {}) {
  const minute = now.getHours() * 60 + now.getMinutes();
  const rise = minutesOfTime(sunrise) ?? 6 * 60;
  const set = minutesOfTime(sunset) ?? 18 * 60;

  let phase;
  if (minute >= rise - 50 && minute < rise + 40) phase = 'dawn';
  else if (minute >= rise + 40 && minute < 11 * 60) phase = 'morning';
  else if (minute >= 11 * 60 && minute < 13 * 60) phase = 'noon';
  else if (minute >= 13 * 60 && minute < set - 60) phase = 'afternoon';
  else if (minute >= set - 60 && minute < set + 40) phase = 'dusk';
  else phase = 'night';

  // How far along its arc the sun (sunrise → sunset) or the moon (sunset → next sunrise) is, 0 to 1.
  const isDay = minute >= rise && minute < set;
  const progress = isDay
    ? (minute - rise) / (set - rise)
    : ((minute - set + DAY) % DAY) / (DAY - (set - rise));

  return { phase, label: PHASES[phase], isDay, progress: Math.min(1, Math.max(0, progress)) };
}

/** Where on the card's arc a body `progress` (0-1) of the way along it sits: { left, top } in %. */
export function arcPosition(progress) {
  return {
    left: 7 + progress * 86,
    top: 84 - Math.sin(Math.PI * progress) * 64,
  };
}
