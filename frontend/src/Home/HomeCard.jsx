import { Link } from 'react-router-dom';
import { Badge, Group, Paper, Text } from '@mantine/core';
import classes from './Home.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';

/**
 * The shell every Home card shares: a bordered card with a title, optional subtitle and count badge,
 * optionally a small graphic (`icon`) beside the title, and an `action` (CappedList's
 * ViewAllButton) at the top right.
 */
export default function HomeCard({ title, subtitle, badge, icon, action, children }) {
  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.cardHead}>
        <div className={classes.cardTitle}>
          {icon}
          <div>
            <Text fw={700} size="sm">
              {title}
            </Text>
            {subtitle && (
              <Text size="xs" c="dimmed">
                {subtitle}
              </Text>
            )}
          </div>
        </div>
        <Group gap="xs" wrap="nowrap" className={classes.cardActions}>
          {badge !== undefined && badge !== null && (
            <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
              {badge}
            </Badge>
          )}
          {action}
        </Group>
      </div>
      {children}
    </Paper>
  );
}

/**
 * One person in a list: avatar, name (with their position's suffix), a subtitle line and an
 * optional right-hand slot (a shift chip, a status badge...). With `to`, the name is a link.
 */
export function PersonRow({ employee, name, subtitle, right, to }) {
  const label = to ? (
    <Link to={to} className={classes.personLink}>
      {name}
    </Link>
  ) : (
    name
  );
  return (
    <div className={classes.person}>
      <EmployeeAvatar employee={employee} size={30} />
      <div className={classes.personText}>
        <span className={classes.personName}>{label}</span>
        {subtitle && <span className={classes.personSub}>{subtitle}</span>}
      </div>
      {right}
    </div>
  );
}

/** A dimmed one-liner for a card with nothing to show. */
export function EmptyNote({ children }) {
  return (
    <Text size="sm" c="dimmed" className={classes.empty}>
      {children}
    </Text>
  );
}
