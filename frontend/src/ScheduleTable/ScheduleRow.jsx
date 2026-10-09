import { Table } from '@mantine/core';
import { Link } from 'react-router-dom';
import ShiftCell from './ShiftCell';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, formatCount, positionAsOf, suffixOf, toneVars, withSuffix } from './scheduleUtils';
import classes from './ScheduleTable.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';
import { nameWithMiddleInitial } from '../EmployeeManagement/employeeUtils';
import { GripIcon } from '../ShiftCodeManager/Icons';

/**
 * One employee row. ID, name (with its position's suffix) and position are read-only;
 * only the shift cells are interactive. Position shown is whatever they held as of this
 * period, not necessarily their current one — see `positionAsOf`. With `onOpenEmployee` (the
 * signed-in user may view employees), the name links to their page's Attendance & shifts tab, opened
 * on this schedule's month and period (`attendanceQuery`); the callback gets the click first and can
 * `preventDefault()` it (unsaved edits). With `reorder` (handlers taking the event and this
 * employee's id), a handle before the name moves the row: drag it, or focus it and press ↑ / ↓.
 * `dragging`: this row is the one being moved.
 */
export default function ScheduleRow({ employee, positions = [], days, shifts, totals, showMeta, shiftByCode, options, onChange, locked, onOpenEmployee, attendanceQuery = '', reorder, dragging = false }) {
  const position = positionAsOf(employee, days[days.length - 1]?.key);
  // "Jose T. Uy, RN": the middle name as an initial, and the suffix (e.g. RN) of the position they
  // held that period after the name.
  const displayName = withSuffix(nameWithMiddleInitial(employee), suffixOf(positions, position));

  return (
    <Table.Tr data-employee-id={employee.id} data-dragging={dragging || undefined}>
      {showMeta && (
        <Table.Td className={cx(classes.stickyId, classes.idCell)} title={employee.idNo}>
          {employee.idNo}
        </Table.Td>
      )}

      <Table.Td className={cx(classes.stickyName, classes.employeeCell)}>
        <div className={classes.employeeCellInner}>
        {reorder && (
          <button
            type="button"
            className={classes.dragHandle}
            data-drag-handle={employee.id}
            aria-label={`Move ${displayName} up or down`}
            title="Drag to move (or press ↑ / ↓)"
            onPointerDown={(event) => reorder.onPointerDown(event, employee.id)}
            onPointerMove={reorder.onPointerMove}
            onPointerUp={reorder.onPointerUp}
            onPointerCancel={reorder.onPointerCancel}
            onKeyDown={(event) => reorder.onKeyDown(event, employee.id)}
          >
            <GripIcon width={14} height={14} />
          </button>
        )}
        {onOpenEmployee ? (
          <Link
            to={`/employees/${employee.id}?tab=attendance${attendanceQuery ? `&${attendanceQuery}` : ''}`}
            className={cx(classes.employee, classes.employeeLink)}
            title={`${displayName}: attendance and shifts`}
            onClick={(event) => onOpenEmployee(event, employee)}
          >
            <EmployeeAvatar employee={employee} size={32} />
            <div className={classes.employeeText}>
              <span className={classes.employeeName}>{displayName}</span>
              <span className={classes.employeePosition}>{position}</span>
            </div>
          </Link>
        ) : (
          <div className={classes.employee}>
            <EmployeeAvatar employee={employee} size={32} />
            <div className={classes.employeeText}>
              <span className={classes.employeeName} title={displayName}>
                {displayName}
              </span>
              <span className={classes.employeePosition} title={position}>
                {position}
              </span>
            </div>
          </div>
        )}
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
