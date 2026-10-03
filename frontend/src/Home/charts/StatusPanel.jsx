import { DonutChart } from '@mantine/charts';
import { ChartBox, ChartEmpty, LegendList } from './ChartParts';
import classes from '../Home.module.css';

/**
 * Employees by status, each slice in the status's own color from the Status tab. `statuses` is
 * homeUtils.js's statusBreakdown (`{ name, count, color }[]`, already limited to the departments
 * the signed-in user may see); the legend beside the donut lists every status with its count.
 */
export default function StatusPanel({ statuses }) {
  const total = statuses.reduce((sum, s) => sum + s.count, 0);
  const data = statuses.map((s) => ({ name: s.name, value: s.count, color: `${s.color}.6` }));
  const summary = `Employees by status: ${statuses.map((s) => `${s.name} ${s.count}`).join(', ')}.`;

  return (
    <>
      {total === 0 ? (
        <ChartEmpty>No employees to show.</ChartEmpty>
      ) : (
        <ChartBox label={summary}>
          <div className={classes.donutRow}>
            <DonutChart data={data} size={150} thickness={24} paddingAngle={2} chartLabel={total} tooltipDataSource="segment" />
            <LegendList
              items={statuses.map((s) => ({ label: s.name, value: s.count, color: `var(--mantine-color-${s.color}-6)` }))}
            />
          </div>
        </ChartBox>
      )}
    </>
  );
}
