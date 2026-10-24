import { Title, Text } from '@mantine/core';
import classes from './PageHeader.module.css';

/**
 * Every page's header (docs/DESIGN_SYSTEM.md): the page's title, an optional `meta` beside it (a count
 * badge), a one-line `description` under it and `actions` at the right (the page's main buttons,
 * staying right when they wrap). `children` are rows under the title (filters, a strip of numbers);
 * `tabs` (FolderTabs) rest on the header's bottom line.
 *
 *   <PageHeader title="Users" description="Who can sign in and use this app." actions={<Button>Add user</Button>}
 *               tabs={<FolderTabs … />} sticky />
 *
 * `sticky` keeps it at the top while the page scrolls (inside a PageCard). `plain` drops the padding,
 * background and bottom line, for a page that isn't a card (Schedule's list). `actionsAtEnd` lines the
 * actions up with the bottom of the title and description (a row of filters). On a phone the actions
 * take a row of their own under the title. `ref` reaches the <header> (to measure it).
 */
export default function PageHeader({
  title,
  meta,
  description,
  actions,
  actionsAtEnd = false,
  tabs,
  sticky = false,
  plain = false,
  className,
  children,
  ref,
}) {
  return (
    <header
      ref={ref}
      className={className ? `${classes.header} ${className}` : classes.header}
      data-sticky={sticky || undefined}
      data-plain={plain || undefined}
      data-tabs={tabs ? true : undefined}
      data-actions-end={actionsAtEnd || undefined}
    >
      <div className={classes.inner}>
        <div className={classes.row}>
          <div className={classes.titles}>
            <div className={classes.titleLine}>
              <Title order={2} className={classes.title}>
                {title}
              </Title>
              {meta}
            </div>
            {description && (
              <Text size="sm" c="dimmed" className={classes.description}>
                {description}
              </Text>
            )}
          </div>
          {actions && <div className={classes.actions}>{actions}</div>}
        </div>
        {children}
      </div>
      {tabs}
    </header>
  );
}
