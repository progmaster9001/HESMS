import { useState } from 'react';
import { BarChart } from '@mantine/charts';
import { SegmentedControl } from '@mantine/core';
import { ChartBox, ChartEmpty } from './ChartParts';
import { useChartAnimation } from '../../motion/useChartAnimation';
import { COUNT_AXIS } from './chartConfig';
import classes from '../Home.module.css';
import useStableValue from '../../hooks/useStableValue';

const VIEWS = [
  { value: 'tenure', label: 'Tenure', axis: 'Years of service' },
  { value: 'age', label: 'Age', axis: 'Age' },
  { value: 'sex', label: 'Sex', axis: 'Sex' },
  { value: 'employment', label: 'Employment', axis: 'Employment type' },
];

/**
 * Who makes up the team, one view at a time: years of service, age bands, sex, or Regular vs
 * Probationary. `data` is `{ tenure, age, sex, employment }`, each `{ label, count }[]` from
 * homeUtils.js (already limited to the departments the signed-in user may see).
 */
export default function ProfilePanel({ data }) {
  const chartAnimation = useChartAnimation();
  const [view, setView] = useState('tenure');
  const current = VIEWS.find((v) => v.value === view);
  const rows = useStableValue(data[view].map((entry) => ({ label: entry.label, Employees: entry.count })));
  const total = rows.reduce((sum, r) => sum + r.Employees, 0);
  const summary = `Employees by ${current.axis.toLowerCase()}: ${rows.map((r) => `${r.label} ${r.Employees}`).join(', ')}.`;

  return (
    <>
      <div className={classes.chartTools}>
        <SegmentedControl size="xs" value={view} onChange={setView} data={VIEWS.map(({ value, label }) => ({ value, label }))} />
      </div>
      {total === 0 ? (
        <ChartEmpty>Nothing to show for this view yet.</ChartEmpty>
      ) : (
        <ChartBox label={summary}>
          <BarChart
            h={220}
            data={rows}
            dataKey="label"
            series={[{ name: 'Employees', color: 'var(--viz-blue)' }]}
            gridAxis="y"
            strokeDasharray="0"
            tickLine="none"
            xAxisLabel={current.axis}
            xAxisProps={{ interval: 0 }}
            yAxisProps={COUNT_AXIS}
            barProps={{ maxBarSize: 24, radius: [4, 4, 0, 0], ...chartAnimation }}
            withBarValueLabel
          />
        </ChartBox>
      )}
    </>
  );
}
