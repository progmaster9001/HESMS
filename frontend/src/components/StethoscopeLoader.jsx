import { Box } from '@mantine/core';
import classes from './StethoscopeLoader.module.css';

/**
 * The app's loading animation, in place of Mantine's spinning circle: a line-drawn stethoscope whose
 * chest piece beats ("lub-dub") and sends a pulse up the tube to the earpieces. It's the Loader's
 * default type (theme.js), so every <Loader>, a Button's `loading` and LoadingOverlay show it, in
 * the Loader's size and colour (--loader-size, --loader-color).
 */
const StethoscopeLoader = ({ className, ...others }) => (
  <Box component="span" className={[classes.loader, className].filter(Boolean).join(' ')} {...others}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {/* The whole instrument, faint. */}
      <g className={classes.outline}>
        <path d="M5 2v2M11 2v2" />
        <path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1" />
        <path d="M8 15a6 6 0 0 0 12 0v-3" />
        <circle cx="20" cy="10" r="2" />
      </g>
      {/* The pulse: up the tube from the chest piece, then along both arms to the earpieces. */}
      <path className={classes.tube} pathLength="100" d="M20 12v3a6 6 0 0 1-12 0" />
      <path className={classes.arm} pathLength="100" d="M8 15a6 6 0 0 1-6-6V5a2 2 0 0 1 2-2h1V2" />
      <path className={classes.arm} pathLength="100" d="M8 15a6 6 0 0 0 6-6V5a2 2 0 0 0-2-2h-1V2" />
      <circle className={classes.chest} cx="20" cy="10" r="2" />
    </svg>
  </Box>
);

StethoscopeLoader.displayName = 'StethoscopeLoader';

export default StethoscopeLoader;
