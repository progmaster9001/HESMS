import { Paper, Text, Title } from '@mantine/core';
import classes from './Panel.module.css';

/**
 * The app's content panel (docs/DESIGN_SYSTEM.md): a flat bordered surface with an optional heading
 * — `title`, a `subtitle` under it, an `icon` before it and `aside` (a count badge, buttons…) at the
 * right — over its content. Home's cards and an employee's Attendance & shifts tab are built from it.
 *
 *   <Panel title="Punches" subtitle="All 22 this half, newest first" aside={<Button>…</Button>}>…</Panel>
 */
export default function Panel({ title, subtitle, icon, aside, className, children, ...rest }) {
  return (
    <Paper withBorder radius="lg" className={className ? `${classes.panel} ${className}` : classes.panel} {...rest}>
      {(title || aside) && (
        <div className={classes.head}>
          <div className={classes.heading}>
            {icon}
            <div className={classes.titles}>
              {title && (
                <Title order={3} size="h6" className={classes.title}>
                  {title}
                </Title>
              )}
              {subtitle && (
                <Text size="xs" c="dimmed">
                  {subtitle}
                </Text>
              )}
            </div>
          </div>
          {aside && <div className={classes.aside}>{aside}</div>}
        </div>
      )}
      {children}
    </Paper>
  );
}
