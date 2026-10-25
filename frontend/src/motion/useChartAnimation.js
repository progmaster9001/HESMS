import { useReducedMotion } from 'framer-motion';
import { useAnimationsDisabled } from './animationPreference';

/**
 * Bar props that let a Mantine BarChart's bars grow into place (Mantine turns the chart library's
 * own animation off) — unless "Disable animations" is on or the system asks for reduced motion.
 *
 *   <BarChart barProps={{ ...SLIM_BARS, ...chartAnimation }} … />
 */
export function useChartAnimation() {
  const disabled = useAnimationsDisabled();
  const reduced = useReducedMotion();
  return disabled || reduced ? { isAnimationActive: false } : { isAnimationActive: true, animationDuration: 600, animationEasing: 'ease-out' };
}
