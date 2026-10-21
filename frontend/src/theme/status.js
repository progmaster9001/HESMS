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
