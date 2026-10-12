import { Link } from 'react-router-dom';
import { Badge, Paper, Text } from '@mantine/core';
import classes from './Home.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';

/**
 * The shell every Home card shares: a bordered card with a title, optional subtitle and count badge,
 * and optionally a small graphic (`icon`) beside the title.
 */
export default function HomeCard({ title, subtitle, badge, icon, children }) {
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

const PRESENCE_LABELS = { in: 'Clocked in', late: 'Clocked in late', out: 'Not clocked in yet' };

/**
 * One person in a list: avatar, name (with their position's suffix), a subtitle line and an
 * optional right-hand slot (a shift chip, a status badge...). With `to`, the name is a link. With
 * `presence` ('in' | 'late' | 'out'), a dot on the avatar says whether they've clocked in.
 */
export function PersonRow({ employee, name, subtitle, right, to, presence }) {
  const label = to ? (
    <Link to={to} className={classes.personLink}>
      {name}
    </Link>
  ) : (
    name
  );
  return (
    <div className={classes.person}>
      {presence ? (
        <span className={classes.avatarWrap} title={PRESENCE_LABELS[presence]}>
          <EmployeeAvatar employee={employee} size={30} />
          <span className={classes.presence} data-state={presence} role="img" aria-label={PRESENCE_LABELS[presence]} />
        </span>
      ) : (
        <EmployeeAvatar employee={employee} size={30} />
      )}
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
