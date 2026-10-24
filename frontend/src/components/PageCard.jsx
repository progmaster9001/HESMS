import { Paper } from '@mantine/core';
import classes from './PageCard.module.css';

/**
 * A page's card (docs/DESIGN_SYSTEM.md): the bordered surface a page sits on, with a PageHeader at
 * its top. On a phone it's the page itself: no border, corners or shadow (AppLayout drops the gutter).
 *
 *   <PageCard><PageHeader title="Holidays" … sticky /><PageBody>…</PageBody></PageCard>
 */
export default function PageCard({ className, children, ...rest }) {
  return (
    <Paper withBorder radius="lg" shadow="xs" className={className ? `${classes.card} ${className}` : classes.card} {...rest}>
      {children}
    </Paper>
  );
}

/** The content under a PageCard's header, padded like a form page's (tokens.css); other props go to the div (a tabpanel's role and ids). */
export function PageBody({ className, children, ...rest }) {
  return (
    <div className={className ? `${classes.body} ${className}` : classes.body} {...rest}>
      {children}
    </div>
  );
}
