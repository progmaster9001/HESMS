import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useAnimationsDisabled } from './animationPreference';

/**
 * A whole number that rolls up from 0 (easing out) the first time it has something to count — on
 * arrival, or when its data comes in a moment later — then simply shows each new value: a count on
 * a card, not a ticker. With "Disable animations" on, or the system asking for reduced motion, it's
 * just the number.
 *
 *   <CountUp value={onDuty} />
 */
export default function CountUp({ value, duration = 700, delay = 150 }) {
  const disabled = useAnimationsDisabled();
  const reduced = useReducedMotion();
  // 'waiting' (nothing to count yet) → 'rolling' → 'done'.
  const [phase, setPhase] = useState('waiting');
  const [shown, setShown] = useState(0);
  const [target, setTarget] = useState(0);
  if (phase === 'waiting' && Number.isFinite(value) && value > 0) {
    if (disabled || reduced) {
      setPhase('done');
    } else {
      setTarget(value);
      setPhase('rolling');
    }
  }

  useEffect(() => {
    if (phase !== 'rolling') return undefined;
    let frame = 0;
    let start = 0;
    const tick = (now) => {
      if (!start) start = now + delay;
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      setShown(Math.round((1 - (1 - t) ** 3) * target));
      if (t < 1) frame = requestAnimationFrame(tick);
      else setPhase('done');
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, target, delay, duration]);

  return phase === 'rolling' ? shown : value;
}
