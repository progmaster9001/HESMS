/**
 * Centralized motion tokens for the whole app — every animated surface
 * (page transitions, the sidebar's active pill, list stagger, Mantine's own
 * Modal/Drawer/Menu transitions) pulls its durations, easings and variants
 * from here instead of hardcoding its own numbers.
 *
 * Durations are in seconds (Framer Motion's unit). `DURATION_MS` mirrors the
 * same values in milliseconds for Mantine's `transitionProps` API. The CSS
 * counterpart lives in `motion.css` as custom properties — keep both in sync.
 */
export const DURATION = { fast: 0.12, base: 0.18, slow: 0.26 };
export const DURATION_MS = { fast: 120, base: 180, slow: 260 };

export const EASE = {
  standard: [0.4, 0, 0.2, 1], // general purpose
  decelerate: [0, 0, 0.2, 1], // entrances
  accelerate: [0.4, 0, 1, 1], // exits
};

/** Default transition passed to <MotionConfig> in App.jsx, applied unless a variant overrides it. */
export const defaultTransition = { duration: DURATION.base, ease: EASE.standard };

/** Mantine `transitionProps` shape (ms-based) for the theme's Modal/Drawer defaults. */
export const modalTransitionProps = {
  transition: 'pop',
  duration: DURATION_MS.base,
  exitDuration: DURATION_MS.fast,
  timingFunction: 'ease',
};

/**
 * Same shape, for the theme's Drawer default (the phone's sidebar): no `transition`, so a drawer
 * slides in from its own side (Mantine picks the slide by `position`) instead of popping.
 */
export const drawerTransitionProps = {
  duration: DURATION_MS.slow,
  exitDuration: DURATION_MS.base,
  timingFunction: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
};

/** Same shape, for the theme's Menu default (lighter/faster — menus open right where you click). */
export const menuTransitionProps = {
  transition: 'fade',
  duration: DURATION_MS.fast,
  timingFunction: 'ease',
};

export const fadeVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.accelerate } },
};

/** Used by AnimatedOutlet for page/route transitions — a subtle fade + rise, nothing flashy. */
export const pageVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE.decelerate } },
  exit: { opacity: 0, y: -8, transition: { duration: DURATION.fast, ease: EASE.accelerate } },
};

/**
 * Sideways, for moving through something in order (a month, a half): the new content comes in from
 * the side you moved towards and the old one leaves the other way. `custom` is the direction, 1
 * (forwards) or -1 (back).
 */
export const slideVariants = {
  enter: (direction) => ({ opacity: 0, x: direction * 28 }),
  center: { opacity: 1, x: 0, transition: { duration: DURATION.slow, ease: EASE.decelerate } },
  exit: (direction) => ({ opacity: 0, x: direction * -28, transition: { duration: DURATION.fast, ease: EASE.accelerate } }),
};

/** Pair for a staggered list: put `listContainerVariants` on the parent, `listItemVariants` on each row. */
export const listContainerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.03, delayChildren: 0.02 } },
};

export const listItemVariants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE.standard } },
};
