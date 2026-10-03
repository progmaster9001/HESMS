import { Link } from 'react-router-dom';
import { Avatar, Badge, Paper, Text } from '@mantine/core';
import { avatarColor, getInitials } from '../ScheduleTable/scheduleUtils';
import classes from './Home.module.css';

/** The shell every Home card shares: a bordered card with a title, optional subtitle and count badge. */
export default function HomeCard({ title, subtitle, badge, children }) {
  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.cardHead}>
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
        {badge !== undefined && badge !== null && (
          <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
            {badge}
          </Badge>
        )}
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
      <Avatar size={30} radius="xl" variant="light" color={avatarColor(employee.name)}>
        {getInitials(employee.name)}
      </Avatar>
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
