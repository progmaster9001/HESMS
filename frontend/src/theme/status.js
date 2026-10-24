/**
 * One Mantine colour per meaning, for a Badge, Alert, ThemeIcon… `color` prop — the same meanings as
 * tokens.css' --app-success / --app-warning / --app-danger / --app-info / --app-neutral. A status is
 * always shown with a word or icon too, never by its colour alone (docs/DESIGN_SYSTEM.md).
 *
 *   <Badge color={STATUS_COLORS.warning} variant="light">Expires soon</Badge>
 */
export const STATUS_COLORS = {
  success: 'teal',
  warning: 'orange',
  danger: 'red',
  info: 'blue',
  neutral: 'gray',
};

/**
 * A count pill's colours from a Mantine colour name (a status's, a tally's): --pill-color for its dot,
 * --pill-soft and --pill-line for its wash and outline — Mantine's own translucent variants, so the
 * pill works in both colour schemes without color-mix() (which Windows 7's browsers lack).
 *
 *   <div className={classes.pill} style={pillVars('teal')}>…</div>
 */
export const pillVars = (color) => ({
  '--pill-color': `var(--mantine-color-${color}-6)`,
  '--pill-soft': `var(--mantine-color-${color}-light)`,
  '--pill-line': `var(--mantine-color-${color}-light-hover)`,
});
