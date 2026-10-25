import { useState } from 'react';
import { AreaChart, BarChart } from '@mantine/charts';
import { SegmentedControl } from '@mantine/core';
import HomeCard from '../HomeCard';
import { ChartBox, ChartEmpty, ChartKey } from './ChartParts';
import { COUNT_AXIS, SLIM_BARS } from './chartConfig';
import { useChartAnimation } from '../../motion/useChartAnimation';
import classes from '../Home.module.css';
import useStableValue from '../../hooks/useStableValue';

/**
 * This period at a glance: how many people are on duty each day of today's schedule period, with
 * today marked — or, switched over, the same days split into AM / Day / PM / Night shifts. `days` are the
 * period's days and `counts` the matching homeUtils.js dayCounts rows (already limited to the
 * departments the signed-in user may see). Today's tick sits on the chart; nothing is plotted for a
 * day nobody has saved a shift for beyond a zero.
 */
export default function PeriodTrendCard({ days, counts, todayKey }) {
  const chartAnimation = useChartAnimation();
  const [mode, setMode] = useState('duty');
  const hasData = counts.some((c) => c.assigned > 0);
  const hasOther = counts.some((c) => c.other > 0);
  const today = days.find((d) => d.key === todayKey);

  // The same arrays while the numbers stay the same, so the chart doesn't grow again each minute.
  const dutyRows = useStableValue(days.map((d, i) => ({ day: String(d.day), 'On duty': counts[i].onDuty })));
  const shiftRows = useStableValue(days.map((d, i) => ({
    day: String(d.day),
    AM: counts[i].am,
    Day: counts[i].day,
    PM: counts[i].pm,
    Night: counts[i].night,
    ...(hasOther ? { Other: counts[i].other } : {}),
  })));
  const shiftSeries = [
    { name: 'AM', color: 'var(--viz-blue)' },
    { name: 'Day', color: 'var(--viz-aqua)' },
    { name: 'PM', color: 'var(--viz-orange)' },
    { name: 'Night', color: 'var(--viz-violet)' },
    ...(hasOther ? [{ name: 'Other', color: 'var(--viz-muted)' }] : []),
  ];
  const referenceLines = today ? [{ x: String(today.day), label: 'Today', labelPosition: 'top', color: 'gray.6' }] : [];

  const peak = counts.reduce((best, c, i) => (c.onDuty > best.onDuty ? { onDuty: c.onDuty, day: days[i].day } : best), { onDuty: 0, day: 0 });
  const summary = hasData
    ? `On duty per day this half. Peak ${peak.onDuty} on day ${peak.day}${today ? `; today ${counts[days.indexOf(today)].onDuty}` : ''}.`
    : 'No shifts saved this half yet.';

  return (
    <HomeCard title="This half" subtitle="People on duty each day of the current half">
      {!hasData ? (
        <ChartEmpty>No shifts saved for this half yet. Save a schedule to see the daily trend.</ChartEmpty>
      ) : (
        <>
          <div className={classes.chartTools}>
            <SegmentedControl
              size="xs"
              value={mode}
              onChange={setMode}
              data={[
                { value: 'duty', label: 'On duty' },
                { value: 'shift', label: 'By shift' },
              ]}
            />
          </div>
          <ChartBox label={summary}>
            {mode === 'duty' ? (
              <AreaChart
                h={230}
                data={dutyRows}
                dataKey="day"
                series={[{ name: 'On duty', color: 'var(--viz-teal)' }]}
                curveType="monotone"
                withDots={false}
                fillOpacity={0.12}
                gridAxis="y"
                strokeDasharray="0"
                tickLine="none"
                yAxisProps={COUNT_AXIS}
                referenceLines={referenceLines}
                areaProps={chartAnimation}
              />
            ) : (
              <BarChart
                h={230}
                data={shiftRows}
                dataKey="day"
                type="stacked"
                series={shiftSeries}
                gridAxis="y"
                strokeDasharray="0"
                tickLine="none"
                yAxisProps={COUNT_AXIS}
                barProps={{ ...SLIM_BARS, ...chartAnimation }}
                referenceLines={referenceLines}
              />
            )}
            {mode === 'shift' && <ChartKey series={shiftSeries} />}
          </ChartBox>
        </>
      )}
    </HomeCard>
  );
}
