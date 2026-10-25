import { useEntranceMotion } from './animationPreference';

/**
 * Bar props that let a Mantine BarChart's bars grow into place (Mantine turns the chart library's
 * own animation off) — at Animations: Full only (Settings › General).
 *
 *   <BarChart barProps={{ ...SLIM_BARS, ...chartAnimation }} … />
 */
export function useChartAnimation() {
  const entrances = useEntranceMotion();
  return !entrances ? { isAnimationActive: false } : { isAnimationActive: true, animationDuration: 600, animationEasing: 'ease-out' };
}
