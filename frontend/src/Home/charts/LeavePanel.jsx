import { BarChart } from '@mantine/charts';
import { Text } from '@mantine/core';
import { ChartBox, ChartEmpty } from './ChartParts';
import { COUNT_AXIS } from './chartConfig';
import { useChartAnimation } from '../../motion/useChartAnimation';
import useStableValue from '../../hooks/useStableValue';

/**
 * Leave credits: how many employees have 0, 1, 2 or 3+ whole credits left (balance minus the credits
 * their saved shifts already use), and how many leave days are taken this period. `leave` is
 * homeUtils.js's leaveBreakdown, already limited to the departments the signed-in user may see.
 */
export default function LeavePanel({ leave }) {
  const chartAnimation = useChartAnimation();
  const rows = useStableValue(leave.bins.map((bin) => ({ credits: bin.label, Employees: bin.count })));
  const total = rows.reduce((sum, r) => sum + r.Employees, 0);
  const summary = `Employees by leave credits left: ${rows.map((r) => `${r.credits} credits ${r.Employees}`).join(', ')}. ${leave.takenThisPeriod} leave days taken this half.`;

  return (
    <>
      {total === 0 ? (
        <ChartEmpty>No employees to show.</ChartEmpty>
      ) : (
        <>
          <Text size="sm">
            <b>{leave.takenThisPeriod}</b> leave {leave.takenThisPeriod === 1 ? 'day' : 'days'} taken this half
          </Text>
          <ChartBox label={summary}>
            <BarChart
              h={200}
              data={rows}
              dataKey="credits"
              series={[{ name: 'Employees', color: 'var(--viz-blue)' }]}
              gridAxis="y"
              strokeDasharray="0"
              tickLine="none"
              xAxisLabel="Credits left"
              yAxisProps={COUNT_AXIS}
              barProps={{ maxBarSize: 24, radius: [4, 4, 0, 0], ...chartAnimation }}
              withBarValueLabel
            />
          </ChartBox>
        </>
      )}
    </>
  );
}
