import classes from './ManagerLayout.module.css';

/**
 * The strip of key numbers at the top of an Employee Management list page:
 *
 *   <StatStrip stats={[{ label: 'Departments', value: 6, note: '7 sub-departments', color: 'var(--mantine-color-blue-6)' }]} />
 */
export function StatStrip({ stats }) {
  return (
    <div className={classes.stats}>
      {stats.map((stat) => (
        <div key={stat.label} className={classes.stat} style={stat.color ? { '--stat-color': stat.color } : undefined}>
          <span className={classes.statLabel}>{stat.label}</span>
          <span className={classes.statValue} title={String(stat.value)}>
            {stat.value}
          </span>
          {stat.note && (
            <span className={classes.statNote} title={stat.note}>
              {stat.note}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** A thin bar filled to `share` (0–1), in `color` (any CSS colour). */
export function Meter({ share, color, label }) {
  const percent = Math.max(0, Math.min(1, share || 0)) * 100;
  return (
    <div className={classes.meter} role="img" aria-label={label ?? `${Math.round(percent)}%`}>
      <div className={classes.meterFill} style={{ width: `${percent}%`, '--meter-color': color }} />
    </div>
  );
}
