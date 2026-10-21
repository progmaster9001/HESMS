import { Text } from '@mantine/core';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import CappedList from './CappedList';
import { EmptyNote, PersonRow } from './HomeCard';

/** How many birthdays show before "View all" (DatesCard's heading). */
export const BIRTHDAYS_SHOWN = 5;

/**
 * This month's birthdays (the people the signed-in user may see), soonest first: the first five; the
 * rest in a dialog (`opened` / `onClose`, opened by DatesCard's View all). `birthdays` is
 * homeUtils.js's birthdaysThisMonth ({ employee, day }[]).
 */
export default function BirthdayList({ birthdays, labelOf, canViewEmployees, monthIndex, opened, onClose }) {
  const month = MONTHS[monthIndex];
  const link = (employee) => (canViewEmployees ? `/employees/${employee.id}` : undefined);

  if (birthdays.length === 0) return <EmptyNote>No birthdays this month.</EmptyNote>;
  return (
    <CappedList
      items={birthdays}
      opened={opened}
      onClose={onClose}
      limit={BIRTHDAYS_SHOWN}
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
  );
}
