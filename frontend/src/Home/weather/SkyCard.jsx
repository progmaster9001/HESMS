import { CLOUDY_KINDS, RAINY_KINDS, describeWeather } from './weatherCodes';
import { arcPosition, skyOf } from './sky';
import { SkyContext } from './skyContext';
import classes from './Weather.module.css';

// Fixed spots (in %) for the stars, so they don't jump around on every render.
const STARS = [
  [8, 18, 2], [16, 42, 1.5], [24, 12, 1.5], [31, 30, 2.5], [39, 8, 1.5], [46, 36, 1.5], [53, 16, 2],
  [61, 40, 1.5], [68, 10, 1.5], [74, 28, 2], [82, 14, 1.5], [88, 38, 2.5], [94, 20, 1.5], [12, 62, 1.5],
  [36, 58, 1.5], [58, 64, 1.5], [79, 56, 1.5],
];
const RAIN_LINES = Array.from({ length: 22 }, (_, i) => [3 + i * 4.5, (i * 37) % 60]);

function CloudShape({ className, style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 64 28" aria-hidden>
      <path d="M14 27h38a10 10 0 0 0 1.5-19.9A15 15 0 0 0 25.4 6.1 12 12 0 0 0 14 27z" />
    </svg>
  );
}

/**
 * The Duties today card: across its top, the sky for the time of day (dawn, morning, noon,
 * afternoon, dusk, night - see sky.js) with the sun or the moon along its arc, stars at night, and
 * cloud and rain when the weather says so; over it, the time of day and how many are on duty now.
 * `children` (the card's body) sit below, on the card's usual background. The dialogs they open
 * wear the sky (skyContext.js).
 *
 *   <SkyCard now={now} weather={weather} count={nowRows.length} total={rows.length} dateLabel={…}>…</SkyCard>
 */
export default function SkyCard({ now, weather, count, total, dateLabel, children }) {
  const sky = skyOf(now, { sunrise: weather?.today?.sunrise, sunset: weather?.today?.sunset });
  const kind = weather?.current ? describeWeather(weather.current.code).kind : null;
  const cloudy = kind !== null && CLOUDY_KINDS.has(kind);
  const partly = kind === 'partly';
  const rainy = kind !== null && RAINY_KINDS.has(kind);
  const body = arcPosition(sky.progress);
  const showStars = (sky.phase === 'night' || sky.phase === 'dawn' || sky.phase === 'dusk') && !cloudy;
  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const look = rainy ? 'rain' : cloudy ? 'cloudy' : undefined;

  return (
    <section className={classes.skyCard}>
      <div className={`${classes.sky} ${classes.skyPaint}`} data-phase={sky.phase} data-weather={look}>
        <div className={classes.scene} aria-hidden>
          {showStars &&
            STARS.map(([left, top, size], i) => (
              <span key={i} className={classes.star} style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${(i % 5) * 0.7}s` }} />
            ))}
          {/* The arc the sun (by day) or the moon (by night) travels along, and the clouds. */}
          <div className={classes.sceneTop}>
            <svg className={classes.arc} viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d="M7 84 Q50 -44 93 84" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className={sky.isDay ? classes.sun : classes.moon} style={{ left: `${body.left}%`, top: `${body.top}%` }} />
            {(cloudy || partly) && (
              <>
                <CloudShape className={classes.cloud} style={{ left: '12%', top: '22%', width: 92 }} />
                <CloudShape className={`${classes.cloud} ${classes.cloudSlow}`} style={{ left: '58%', top: '8%', width: 120 }} />
                {cloudy && <CloudShape className={classes.cloud} style={{ left: '34%', top: '44%', width: 78 }} />}
              </>
            )}
          </div>
          {rainy &&
            RAIN_LINES.map(([left, delay], i) => (
              <span key={i} className={classes.raindrop} style={{ left: `${left}%`, animationDelay: `-${(delay / 60) * 1.6}s` }} />
            ))}
          <svg className={classes.hills} viewBox="0 0 400 40" preserveAspectRatio="none">
            <path d="M0 40V26c40-10 70-14 110-6s70 12 120 2 90-16 170-4v22z" />
          </svg>
        </div>

        <div className={classes.skyText}>
          <div>
            <div className={classes.kicker}>Duties today</div>
            <div className={classes.phase}>{sky.label}</div>
            <div className={classes.skyMeta}>
              {time} · {dateLabel}
            </div>
          </div>
          <div className={classes.skyCount}>
            <span className={classes.skyNumber}>{count}</span>
            <span className={classes.skyMeta}>
              on duty now
              <br />
              {total} with duty today
            </span>
          </div>
        </div>
      </div>

      <div className={classes.skyContent}>
        <SkyContext.Provider value={{ phase: sky.phase, weather: look }}>{children}</SkyContext.Provider>
      </div>
    </section>
  );
}
