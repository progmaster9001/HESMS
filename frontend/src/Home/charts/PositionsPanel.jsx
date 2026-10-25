import { BarChart } from '@mantine/charts';
import { ChartBox, ChartEmpty } from './ChartParts';
import { useChartAnimation } from '../../motion/useChartAnimation';
import { COUNT_AXIS } from './chartConfig';
import useStableValue from '../../hooks/useStableValue';

/**
 * The most common positions among the employees the signed-in user may see, as horizontal bars with
 * the count at the tip. `positions` is homeUtils.js's topPositions (`{ label, count }[]`).
 */
export default function PositionsPanel({ positions }) {
  const chartAnimation = useChartAnimation();
  const rows = useStableValue(positions.map((p) => ({ position: p.label, Employees: p.count })));
  const summary = `Most common positions: ${rows.map((r) => `${r.position} ${r.Employees}`).join(', ')}.`;

  return (
    <>
      {rows.length === 0 ? (
        <ChartEmpty>No employees to show.</ChartEmpty>
      ) : (
        <ChartBox label={summary}>
          <BarChart
            h={Math.max(130, rows.length * 34 + 30)}
            data={rows}
            dataKey="position"
            orientation="vertical"
            series={[{ name: 'Employees', color: 'var(--viz-blue)' }]}
            gridAxis="x"
            strokeDasharray="0"
            tickLine="none"
            xAxisProps={COUNT_AXIS}
            yAxisProps={{ width: 130 }}
            barProps={{ maxBarSize: 24, radius: [0, 4, 4, 0], ...chartAnimation }}
            withBarValueLabel
          />
        </ChartBox>
      )}
    </>
  );
}
