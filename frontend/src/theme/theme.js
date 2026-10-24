import { Loader, createTheme } from '@mantine/core';
import StethoscopeLoader from '../components/StethoscopeLoader';
import { drawerTransitionProps, menuTransitionProps, modalTransitionProps } from '../motion/motion';

/**
 * The app's Mantine theme — the one source for its type, spacing, corners and shadows (see
 * docs/DESIGN_SYSTEM.md). CSS modules use the variables Mantine generates from it
 * (`--mantine-font-size-sm`, `--mantine-spacing-md`, `--mantine-radius-md`…) and the app's own
 * colour roles in tokens.css, rather than numbers of their own.
 *
 * Inter is served by the app itself (@fontsource-variable/inter, imported in App.jsx), so it shows
 * without an internet connection; the system fonts after it are only a fallback while it loads.
 */
const FONT = '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Modal/Drawer/Menu transitions (src/motion/motion.js) — every modal in the app picks these up. With
// "Disable animations" on (Settings › General, per browser) they open and close instantly.
const NO_TRANSITION = { duration: 0, exitDuration: 0 };

export const buildTheme = (still) =>
  createTheme({
    primaryColor: 'teal',
    fontFamily: FONT,
    fontFamilyMonospace: 'ui-monospace, "Cascadia Mono", Consolas, monospace',

    // Type scale: 12 supporting text · 14 body, labels and controls · 16 emphasised body · 18 / 20 large.
    fontSizes: { xs: '0.75rem', sm: '0.875rem', md: '1rem', lg: '1.125rem', xl: '1.25rem' },
    lineHeights: { xs: '1.4', sm: '1.45', md: '1.55', lg: '1.55', xl: '1.6' },
    // h1 page title (28) · h2 page title in a toolbar, section (24) · h3 section (20) · h4 subsection (18).
    headings: {
      fontFamily: FONT,
      fontWeight: '600',
      sizes: {
        h1: { fontSize: '1.75rem', lineHeight: '1.25' },
        h2: { fontSize: '1.5rem', lineHeight: '1.3' },
        h3: { fontSize: '1.25rem', lineHeight: '1.35' },
        h4: { fontSize: '1.125rem', lineHeight: '1.4' },
        h5: { fontSize: '1rem', lineHeight: '1.45' },
        h6: { fontSize: '0.875rem', lineHeight: '1.45' },
      },
    },

    // Spacing on a 4px grid: 8 · 12 · 16 · 24 · 32 (4px itself is tokens.css' --app-space-2xs).
    spacing: { xs: '0.5rem', sm: '0.75rem', md: '1rem', lg: '1.5rem', xl: '2rem' },

    // Restrained corners: controls and cards 6px, dialogs and panels 8px.
    radius: { xs: '2px', sm: '4px', md: '6px', lg: '8px', xl: '12px' },
    defaultRadius: 'md',

    // Soft, low shadows — only for things that float (menus, popovers, dialogs), not for cards.
    shadows: {
      xs: '0 1px 2px rgba(16, 24, 40, 0.05)',
      sm: '0 1px 3px rgba(16, 24, 40, 0.08), 0 1px 2px rgba(16, 24, 40, 0.04)',
      md: '0 4px 8px -2px rgba(16, 24, 40, 0.08), 0 2px 4px -2px rgba(16, 24, 40, 0.04)',
      lg: '0 12px 16px -4px rgba(16, 24, 40, 0.08), 0 4px 6px -2px rgba(16, 24, 40, 0.03)',
      xl: '0 20px 24px -4px rgba(16, 24, 40, 0.1), 0 8px 8px -4px rgba(16, 24, 40, 0.04)',
    },

    components: {
      Modal: { defaultProps: { transitionProps: still ? NO_TRANSITION : modalTransitionProps } },
      Drawer: { defaultProps: { transitionProps: still ? NO_TRANSITION : drawerTransitionProps } },
      Menu: { defaultProps: { transitionProps: still ? NO_TRANSITION : menuTransitionProps } },
      // Loading everywhere (<Loader>, a Button's `loading`, LoadingOverlay) is the stethoscope.
      Loader: Loader.extend({ defaultProps: { loaders: { ...Loader.defaultLoaders, stethoscope: StethoscopeLoader }, type: 'stethoscope' } }),
    },
  });
