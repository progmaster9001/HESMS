import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Badge, Text } from '@mantine/core';
import CappedList, { ViewAllButton } from './CappedList';
import { hasMore } from './homeUtils';
import HomeCard, { EmptyNote, PersonRow } from './HomeCard';
import classes from './Home.module.css';

/**
 * Everything on Home that asks for action, in one place, all limited to the departments the
 * signed-in user may see: PRC licenses that have expired or will soon, people already over this
 * period's working-day threshold, people with more leave-consuming shifts than leave credits, and
 * this period's schedules that have no saved shifts yet (each linking to the schedule only for roles
 * that may open schedules, Schedule Edit). Employee names link to their page only when the user is
 * allowed to open Employees (canViewEmployees). Home passes an empty list for a kind the role may
 * not see (Users › Access matrix › Home: Needs attention; Leave credits exceeded). Each list shows
 * its first few, with a "View all" button at the right of its heading that opens the whole list.
 */
export default function AttentionCard({
  licenses,
  overtime,
  emptySchedules,
  leaveOverages = [],
  labelOf,
  departmentName,
  canViewEmployees,
  canOpenSchedules,
  threshold,
  licenseWarningDays = 60,
}) {
  const link = (employee) => (canViewEmployees ? `/employees/${employee.id}` : undefined);
  const issues = licenses.length + overtime.length + leaveOverages.length + emptySchedules.length;
  const credits = (n) => `${n} ${n === 1 ? 'credit' : 'credits'}`;
  // Which section's whole list is open: 'licenses', 'overtime', 'leave' or 'schedules'.
  const [allOpen, setAllOpen] = useState(null);
  const viewAll = (items, key) => hasMore(items) && <ViewAllButton count={items.length} onClick={() => setAllOpen(key)} />;
  const dialog = (key) => ({ opened: allOpen === key, onClose: () => setAllOpen(null) });

  return (
    <HomeCard title="Needs attention" subtitle="What to act on, most pressing first" badge={issues}>
      {issues === 0 && <EmptyNote>Nothing needs attention right now.</EmptyNote>}

      {licenses.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              PRC licenses
            </Text>
            {viewAll(licenses, 'licenses')}
          </div>
          <CappedList
            items={licenses}
            {...dialog('licenses')}
            title="PRC licenses needing attention"
            subtitle={`Expired or expiring within ${licenseWarningDays} days`}
            searchOf={({ employee, status }) => `${employee.name} ${employee.position} ${status.label}`}
            renderItem={({ employee, status }) => {
              const { name, position } = labelOf(employee);
              return (
                <PersonRow
                  key={employee.id}
                  employee={employee}
                  name={name}
                  subtitle={position}
                  to={link(employee)}
                  right={
                    <Badge variant="light" color={status.color} size="sm" radius="sm" tt="none">
                      {status.label}
                    </Badge>
                  }
                />
              );
            }}
          />
        </div>
      )}

      {overtime.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              Over {threshold} working days this half
            </Text>
            {viewAll(overtime, 'overtime')}
          </div>
          <CappedList
            items={overtime}
            {...dialog('overtime')}
            title={`Over ${threshold} working days`}
            subtitle="This half so far"
            searchOf={({ employee }) => `${employee.name} ${employee.position}`}
            renderItem={({ employee, days }) => {
              const { name, position } = labelOf(employee);
              return (
                <PersonRow
                  key={employee.id}
                  employee={employee}
                  name={name}
                  subtitle={position}
                  to={link(employee)}
                  right={
                    <Badge variant="light" color="orange" size="sm" radius="sm" tt="none">
                      {days} days
                    </Badge>
                  }
                />
              );
            }}
          />
        </div>
      )}

      {leaveOverages.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              Over their leave credits
            </Text>
            {viewAll(leaveOverages, 'leave')}
          </div>
          <CappedList
            items={leaveOverages}
            {...dialog('leave')}
            title="Leave credits exceeded"
            subtitle="More leave-consuming shifts than credits, most over first"
            searchOf={({ employee }) => `${employee.name} ${employee.position}`}
            renderItem={({ employee, balance, used, over }) => (
              <PersonRow
                key={employee.id}
                employee={employee}
                name={labelOf(employee).name}
                subtitle={`${credits(balance)} · ${used} used`}
                to={canViewEmployees ? `/employees/${employee.id}?tab=attendance` : undefined}
                right={
                  <Badge color="red" variant="light" size="sm" radius="sm" tt="none">
                    {over} over
                  </Badge>
                }
              />
            )}
          />
        </div>
      )}

      {emptySchedules.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              Schedules with no saved shifts
            </Text>
            {viewAll(emptySchedules, 'schedules')}
          </div>
          <CappedList
            items={emptySchedules}
            {...dialog('schedules')}
            title="Schedules with no saved shifts"
            subtitle="This half"
            searchPlaceholder="Search schedule or department"
            searchOf={(schedule) => `${schedule.name} ${departmentName(schedule.departmentId)}`}
            renderItem={(schedule) => (
              <Text key={schedule.id} size="sm">
                {canOpenSchedules ? (
                  <Anchor component={Link} to={`/schedule/table?schedule=${schedule.id}`} size="sm">
                    {schedule.name}
                  </Anchor>
                ) : (
                  schedule.name
                )}
                <Text component="span" size="xs" c="dimmed">
                  {' '}
                  · {departmentName(schedule.departmentId)}
                </Text>
              </Text>
            )}
          />
        </div>
      )}
    </HomeCard>
  );
}
