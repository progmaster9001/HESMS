import { Link } from 'react-router-dom';
import { Anchor, Badge, Text } from '@mantine/core';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import CappedList from './CappedList';
import HomeCard, { EmptyNote, PersonRow } from './HomeCard';
import classes from './Home.module.css';

/**
 * Things worth a look, all limited to the departments the signed-in user may see: PRC licenses
 * that have expired or will soon, people already over this period's working-day threshold, this
 * period's schedules that have no saved shifts yet, and birthdays this month. Employee names link
 * to their page only when the user is allowed to open Employees (canViewEmployees). Each list of
 * people shows its first 10, with a "View all" button that opens the full list in a dialog.
 */
export default function AttentionCard({
  licenses,
  overtime,
  emptySchedules,
  birthdays,
  labelOf,
  departmentName,
  canViewEmployees,
  threshold,
  licenseWarningDays = 60,
  monthIndex,
}) {
  const link = (employee) => (canViewEmployees ? `/employees/${employee.id}` : undefined);
  const issues = licenses.length + overtime.length + emptySchedules.length;
  const month = MONTHS[monthIndex];

  return (
    <HomeCard title="Needs attention" subtitle="Licenses, overtime and schedules" badge={issues}>
      {issues === 0 && <EmptyNote>Nothing needs attention right now.</EmptyNote>}

      {licenses.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              PRC licenses
            </Text>
          </div>
          <CappedList
            items={licenses}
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
              Over {threshold} working days this period
            </Text>
          </div>
          <CappedList
            items={overtime}
            title={`Over ${threshold} working days`}
            subtitle="This schedule period so far"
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

      {emptySchedules.length > 0 && (
        <div className={classes.section}>
          <div className={classes.sectionHead}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              Schedules with no saved shifts
            </Text>
          </div>
          <div className={classes.compactList}>
            {emptySchedules.map((schedule) => (
              <Text key={schedule.id} size="sm">
                <Anchor component={Link} to={`/schedule/table?schedule=${schedule.id}`} size="sm">
                  {schedule.name}
                </Anchor>
                <Text component="span" size="xs" c="dimmed">
                  {' '}
                  · {departmentName(schedule.departmentId)}
                </Text>
              </Text>
            ))}
          </div>
        </div>
      )}

      <div className={classes.section}>
        <div className={classes.sectionHead}>
          <Text size="xs" fw={700} c="dimmed" tt="uppercase">
            Birthdays in {month}
          </Text>
        </div>
        {birthdays.length === 0 ? (
          <EmptyNote>No birthdays this month.</EmptyNote>
        ) : (
          <CappedList
            items={birthdays}
            title={`Birthdays in ${month}`}
            searchOf={({ employee }) => `${employee.name} ${employee.position}`}
            renderItem={({ employee, day }) => {
              const { name, position } = labelOf(employee);
              return (
                <PersonRow
                  key={employee.id}
                  employee={employee}
                  name={name}
                  subtitle={position}
                  to={link(employee)}
                  right={
                    <Text size="xs" c="dimmed">
                      {month.slice(0, 3)} {day}
                    </Text>
                  }
                />
              );
            }}
          />
        )}
      </div>
    </HomeCard>
  );
}
