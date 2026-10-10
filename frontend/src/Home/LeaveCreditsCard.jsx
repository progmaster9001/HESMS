import { Badge } from '@mantine/core';
import CappedList from './CappedList';
import HomeCard, { EmptyNote, PersonRow } from './HomeCard';

const SHOWN = 5;

/**
 * Employees (the ones the signed-in user may see) with more leave-consuming shifts than leave
 * credits — a schedule can be saved that way, their balance going below zero. Most over first: the
 * first five, with a button that opens everyone. `overages` is employeeScheduleUtils.js's
 * getLeaveCreditOverages ({ employee, balance, used, over }[]).
 */
export default function LeaveCreditsCard({ overages, labelOf, canViewEmployees }) {
  const link = (employee) => (canViewEmployees ? `/employees/${employee.id}?tab=attendance` : undefined);
  const credits = (n) => `${n} ${n === 1 ? 'credit' : 'credits'}`;

  return (
    <HomeCard title="Leave credits exceeded" subtitle="More leave-consuming shifts than credits" badge={overages.length}>
      {overages.length === 0 ? (
        <EmptyNote>Nobody is over their leave credits.</EmptyNote>
      ) : (
        <CappedList
          items={overages}
          limit={SHOWN}
          title="Leave credits exceeded"
          subtitle="More leave-consuming shifts than credits, most over first"
          searchOf={({ employee }) => `${employee.name} ${employee.position}`}
          renderItem={({ employee, balance, used, over }) => {
            const { name } = labelOf(employee);
            return (
              <PersonRow
                key={employee.id}
                employee={employee}
                name={name}
                subtitle={`${credits(balance)} · ${used} used`}
                to={link(employee)}
                right={
                  <Badge color="red" variant="light" size="sm" radius="sm" tt="none">
                    {over} over
                  </Badge>
                }
              />
            );
          }}
        />
      )}
    </HomeCard>
  );
}
