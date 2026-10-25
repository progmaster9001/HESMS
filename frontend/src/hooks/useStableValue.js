import { useState } from 'react';

/**
 * `value`, but the same object as last time while its contents haven't changed (compared as JSON) —
 * for a chart's data, which is rebuilt on every render: the chart library restarts its animation
 * whenever it's handed a new array, so without this its bars would grow again on each re-render
 * (Home's every-minute clock, hovering a day on an employee's attendance).
 *
 *   const rows = useStableValue(days.map(…));
 */
export default function useStableValue(value) {
  const json = JSON.stringify(value);
  const [kept, setKept] = useState({ json, value });
  if (kept.json !== json) {
    setKept({ json, value });
    return value;
  }
  return kept.value;
}
