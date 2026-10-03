import { Avatar, Table } from '@mantine/core';
import ShiftCell from './ShiftCell';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { avatarColor, cx, formatCount, getInitials, positionAsOf, suffixOf, toneVars, withSuffix } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

/**
 * One employee row. ID, name (with its position's suffix) and position are read-only;
 * only the shift cells are interactive. Position shown is whatever they held as of this
 * period, not necessarily their current one — see `positionAsOf`.
 */
export default function ScheduleRow({ employee, positions = [], days, shifts, totals, showMeta, shiftByCode, options, onChange, locked }) {
  const position = positionAsOf(employee, days[days.length - 1]?.key);
  // The suffix (e.g. RN) of the position they held that period, shown after their name.
  const displayName = withSuffix(employee.name, suffixOf(positions, position));

  return (
    <Table.Tr>
      {showMeta && (
        <Table.Td className={cx(classes.stickyId, classes.idCell)} title={employee.idNo}>
          {employee.idNo}
        </Table.Td>
      )}

      <Table.Td className={cx(classes.stickyName, classes.employeeCell)}>
        <div className={classes.employee}>
          <Avatar size={32} radius="xl" variant="light" color={avatarColor(employee.name)}>
            {getInitials(employee.name)}
          </Avatar>
          <div className={classes.employeeText}>
            <span className={classes.employeeName} title={displayName}>
              {displayName}
            </span>
            <span className={classes.employeePosition} title={position}>
              {position}
            </span>
          </div>
        </div>
      </Table.Td>

      {days.map((day) => {
        const value = shifts?.[day.key] ?? '';
        return (
          <ShiftCell
            key={day.key}
            employeeId={employee.id}
            dateKey={day.key}
            value={value}
            shift={shiftByCode[value]}
            isWeekend={day.isWeekend}
            isToday={day.isToday}
            options={options}
            onChange={onChange}
            locked={locked}
          />
        );
      })}

      {TOTAL_COLUMNS.map((col, index) => {
        const count = totals[col.key];
        const emphasis = col.textColor && count > 0 ? { color: `var(--mantine-color-${col.textColor}-6)` } : null;
        return (
          <Table.Td
            key={col.key}
            className={cx(classes.totalCell, index === 0 && classes.totalStart)}
            style={{ ...toneVars(col.color), ...emphasis }}
          >
            <span className={count === 0 ? classes.zero : undefined}>{formatCount(count)}</span>
          </Table.Td>
        );
      })}
    </Table.Tr>
  );
}
