import { Badge } from '@mantine/core';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import CappedList from './CappedList';
import { EmptyNote, PersonRow } from './HomeCard';
import classes from './Home.module.css';

/**
 * Who isn't working today: people with a day off / leave code (shown with that code), and people
 * rostered on a schedule this period who have no shift for today yet. Both lists are already
 * limited to the departments the signed-in user may see; each shows its first 5 people, with a
 * "View all" button that opens the full list in a dialog.
 */
export default function NotOnDutyPanel({ offRows, unassigned, labelOf, dateLabel }) {
  return (
    <>
      <div className={classes.section}>
        <div className={classes.sectionHead}>
          <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
            On leave / off · {offRows.length}
          </Badge>
        </div>
        {offRows.length === 0 ? (
          <EmptyNote>Nobody is on leave or off today.</EmptyNote>
        ) : (
          <CappedList
            items={offRows}
            title="On leave / off today"
            subtitle={dateLabel}
            searchOf={({ employee, code, shift }) => `${employee.name} ${employee.position} ${code} ${shift.name}`}
            renderItem={({ employee, code, shift }) => {
              const { name, position } = labelOf(employee);
              return (
                <PersonRow
                  key={employee.id}
                  employee={employee}
                  name={name}
                  subtitle={position}
                  right={<ShiftBadge code={code} background={shift.background} color={shift.color} title={shift.name} />}
                />
              );
            }}
          />
        )}
      </div>

      <div className={classes.section}>
        <div className={classes.sectionHead}>
          <Badge variant="light" color="orange" size="sm" radius="sm" tt="none" data-tone="warn">
            No shift assigned yet · {unassigned.length}
          </Badge>
        </div>
        {unassigned.length === 0 ? (
          <EmptyNote>Everyone on a schedule has a shift today.</EmptyNote>
        ) : (
          <CappedList
            items={unassigned}
            title="No shift assigned yet"
            subtitle={dateLabel}
            searchOf={(employee) => `${employee.name} ${employee.position}`}
            renderItem={(employee) => {
              const { name, position } = labelOf(employee);
              return <PersonRow key={employee.id} employee={employee} name={name} subtitle={position} />;
            }}
          />
        )}
      </div>
    </>
  );
}
