import { useState } from 'react';
import { Text } from '@mantine/core';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import BirthdayCake from './BirthdayCake';
import CappedList, { ViewAllButton } from './CappedList';
import { hasMore } from './homeUtils';
import HomeCard, { EmptyNote, PersonRow } from './HomeCard';

const SHOWN = 5;

/**
 * This month's birthdays (the people the signed-in user may see), soonest first: the first five,
 * with a button that opens everyone. Sits beside the Holidays card on a wide screen, under it on a
 * phone. `birthdays` is homeUtils.js's birthdaysThisMonth ({ employee, day }[]).
 */
export default function BirthdaysCard({ birthdays, labelOf, canViewEmployees, monthIndex }) {
  const month = MONTHS[monthIndex];
  const link = (employee) => (canViewEmployees ? `/employees/${employee.id}` : undefined);
  const [allOpen, setAllOpen] = useState(false);

  return (
    <HomeCard
      title="Birthdays"
      subtitle={`Celebrating in ${month}`}
      badge={birthdays.length}
      icon={<BirthdayCake />}
      action={hasMore(birthdays, SHOWN) && <ViewAllButton onClick={() => setAllOpen(true)} />}
    >
      {birthdays.length === 0 ? (
        <EmptyNote>No birthdays this month.</EmptyNote>
      ) : (
        <CappedList
          items={birthdays}
          opened={allOpen}
          onClose={() => setAllOpen(false)}
          limit={SHOWN}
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
    </HomeCard>
  );
}
