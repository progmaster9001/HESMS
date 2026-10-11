import { describeWeather } from './weatherCodes';

/**
 * A weather icon drawn here (no images from elsewhere): sun or moon, clouds, rain, lightning, fog,
 * snow - by Open-Meteo's code and whether it's day.
 *
 *   <WeatherIcon code={61} isDay size={48} />
 */
const SUN = '#f7b733';
const SUN_RAYS = '#f59f00';
const MOON = '#f1e3a4';
const CLOUD = '#cfd8e3';
const CLOUD_DARK = '#94a3b8';
const RAIN = '#4dabf7';
const BOLT = '#fab005';

function Sun({ x = 12, y = 12, r = 4.6 }) {
  const rays = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <g>
      {rays.map((angle) => {
        const a = (angle * Math.PI) / 180;
        return (
          <line
            key={angle}
            x1={x + Math.cos(a) * (r + 1.8)}
            y1={y + Math.sin(a) * (r + 1.8)}
            x2={x + Math.cos(a) * (r + 3.6)}
            y2={y + Math.sin(a) * (r + 3.6)}
            stroke={SUN_RAYS}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      })}
      <circle cx={x} cy={y} r={r} fill={SUN} />
    </g>
  );
}

function Moon({ x = 12, y = 11, r = 6 }) {
  // A crescent: the disc, with a second disc cut out of it.
  return <path d={`M${x + r * 0.35} ${y - r} A${r} ${r} 0 1 0 ${x + r} ${y + r * 0.35} A${r * 0.8} ${r * 0.8} 0 1 1 ${x + r * 0.35} ${y - r}Z`} fill={MOON} />;
}

function Cloud({ dx = 0, dy = 0, color = CLOUD, scale = 1 }) {
  return (
    <path
      transform={`translate(${dx} ${dy}) scale(${scale})`}
      d="M7 19h10.5a4 4 0 0 0 .4-7.98A5.5 5.5 0 0 0 7.4 10.1 4.5 4.5 0 0 0 7 19z"
      fill={color}
    />
  );
}

const drops = (count, heavy) =>
  Array.from({ length: count }, (_, i) => {
    const x = 8 + i * (9 / Math.max(1, count - 1));
    return <line key={i} x1={x} y1="19.5" x2={x - 1.2} y2={heavy ? 23.5 : 22.5} stroke={RAIN} strokeWidth="1.5" strokeLinecap="round" />;
  });

export default function WeatherIcon({ code, isDay = true, size = 24, title }) {
  const { label, kind } = describeWeather(code);
  const sky = isDay ? <Sun /> : <Moon />;
  let body;
  switch (kind) {
    case 'clear':
      body = isDay ? <Sun r={5.2} /> : <Moon />;
      break;
    case 'partly':
      body = (
        <>
          <g transform="translate(-3 -3)">{isDay ? <Sun r={4.2} /> : <Moon r={5} />}</g>
          <Cloud dx={1.5} dy={1} />
        </>
      );
      break;
    case 'cloudy':
      body = (
        <>
          <Cloud dx={-3} dy={-3} color={CLOUD_DARK} scale={0.9} />
          <Cloud dx={1} dy={0.5} />
        </>
      );
      break;
    case 'fog':
      body = (
        <>
          <Cloud dy={-3} color={CLOUD_DARK} />
          {[18, 21, 24].map((y, i) => (
            <line key={y} x1={4 + i} y1={y - 0.5} x2={20 - i} y2={y - 0.5} stroke={CLOUD} strokeWidth="1.6" strokeLinecap="round" />
          ))}
        </>
      );
      break;
    case 'drizzle':
    case 'rain':
    case 'heavy':
      body = (
        <>
          {kind === 'drizzle' && <g transform="translate(-3 -4)">{sky}</g>}
          <Cloud dy={-3} color={kind === 'heavy' ? CLOUD_DARK : CLOUD} />
          {drops(kind === 'drizzle' ? 2 : kind === 'heavy' ? 4 : 3, kind === 'heavy')}
        </>
      );
      break;
    case 'storm':
      body = (
        <>
          <Cloud dy={-3} color={CLOUD_DARK} />
          <path d="M12.5 15.5l-3 4.5h2.6l-1.6 4 4.4-5.4h-2.7l1.8-3.1z" fill={BOLT} />
        </>
      );
      break;
    case 'snow':
      body = (
        <>
          <Cloud dy={-3} />
          {[8, 12, 16].map((x) => (
            <circle key={x} cx={x} cy={21.5} r="1.2" fill="#e7f5ff" stroke={RAIN} strokeWidth="0.5" />
          ))}
        </>
      );
      break;
    default:
      body = <Cloud />;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 25" role="img" aria-label={title ?? label} style={{ overflow: 'visible', flex: 'none' }}>
      <title>{title ?? label}</title>
      {body}
    </svg>
  );
}
