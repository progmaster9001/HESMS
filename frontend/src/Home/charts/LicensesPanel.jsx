import { DonutChart } from '@mantine/charts';
import { ChartBox, ChartEmpty, LegendList } from './ChartParts';
import classes from '../Home.module.css';

/** The slices; "soon" is the configured warning period (Employee Management › Configuration). */
const slicesFor = (warningDays) => [
  { key: 'valid', label: 'Valid', color: 'var(--viz-good)' },
  { key: 'expiring', label: `Expires within ${warningDays} days`, color: 'var(--viz-warning)' },
  { key: 'expired', label: 'Expired', color: 'var(--viz-critical)' },
];

/**
 * PRC license standing for the licensed employees the signed-in user may see: valid, expiring
 * soon (within the configured number of days), or expired. These are status colors, so every slice is also named (in the legend
 * and in the chart's summary) — color is never the only signal. `breakdown` is homeUtils.js's
 * licenseBreakdown (null when nobody is licensed).
 */
export default function LicensesPanel({ breakdown }) {
  const allSlices = slicesFor(breakdown?.warningDays ?? 60);
  const slices = breakdown ? allSlices.filter((s) => breakdown[s.key] > 0) : [];
  const total = breakdown ? breakdown.valid + breakdown.expiring + breakdown.expired : 0;
  const summary = breakdown
    ? `PRC licenses: ${allSlices.map((s) => `${breakdown[s.key]} ${s.label.toLowerCase()}`).join(', ')}.`
    : 'No licensed employees.';

  return (
    <>
      {!breakdown ? (
        <ChartEmpty>No licensed employees in your departments.</ChartEmpty>
      ) : (
        <ChartBox label={summary}>
          <div className={classes.donutRow}>
            <DonutChart
              data={slices.map((s) => ({ name: s.label, value: breakdown[s.key], color: s.color }))}
              size={150}
              thickness={24}
              paddingAngle={2}
              chartLabel={total}
              tooltipDataSource="segment"
            />
            <LegendList items={allSlices.map((s) => ({ label: s.label, value: breakdown[s.key], color: s.color }))} />
          </div>
        </ChartBox>
      )}
    </>
  );
}
