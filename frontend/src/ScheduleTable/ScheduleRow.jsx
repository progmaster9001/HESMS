import { Table } from '@mantine/core';
import { Link, useLocation } from 'react-router-dom';
import ShiftCell, { ResizeEdge } from './ShiftCell';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, dayEdge, formatCount, pinRight, toneVars } from './scheduleUtils';
import classes from './ScheduleTable.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';
import { GripIcon, TrashIcon } from '../ShiftCodeManager/Icons';

/**
 * One employee row. ID, name (with its position's suffix) and position are read-only and come
 * from `line` — the row as kept on the schedule when they were put on it (see rosterLineOf in
 * scheduleUtils.js), so later changes to the employee don't rewrite it; only the shift cells are
 * interactive. With `canOpenEmployee` (the signed-in user may view employees), the name links to
 * their page's Attendance & shifts tab, opened on this schedule's month and period
 * (`attendanceQuery`). With `onRemove`, a button at the row's left takes them off the schedule (the
 * page asks first). With `reorder` (handlers taking the event and this
 * employee's id), a handle before the name moves the row: drag it, or focus it and press ↑ / ↓.
 * `dragging`: this row is the one being moved. `cells`: the day cells selected, the active one and
 * the one whose shift list is open, with their handlers (useCellSelection).
 */
export default function ScheduleRow({ employee, line, days, shifts, totals, showMeta, showName = true, totalColumns = TOTAL_COLUMNS, shiftByCode, options, locked, canOpenEmployee = false, attendanceQuery = '', reorder, dragging = false, cells, onRemove }) {
  // "Jose T. Uy, RN": the middle name as an initial, and the suffix (e.g. RN) of the position they
  // held that period after the name.
  const { idNo, name: displayName, position } = line;
  // The employee's page goes back here (`from`), not to the employee list.
  const location = useLocation();
  const remove = onRemove && (
    <button type="button" className={classes.removeRow} aria-label={`Remove ${displayName}`} title="Remove from this schedule" onClick={() => onRemove(employee, displayName)}>
      <TrashIcon width={13} height={13} />
    </button>
  );

  return (
    <Table.Tr data-employee-id={employee.id} data-dragging={dragging || undefined}>
      {showMeta && (
        <Table.Td className={cx(classes.stickyId, classes.idCell)} title={showName ? idNo : `${idNo} · ${displayName}`}>
          <div className={classes.idCellInner}>
            {remove}
            <span>{idNo}</span>
          </div>
          {!showName && <ResizeEdge edge="start" place="before" extra />}
        </Table.Td>
      )}

      {/* Hidden when the days have been dragged over it (useDayResize): just the ID column then. */}
      {showName && (
        <Table.Td className={cx(classes.stickyName, classes.employeeCell)}>
          <div className={classes.employeeCellInner}>
          {!showMeta && remove}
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
          {canOpenEmployee ? (
            <Link
              to={`/employees/${employee.id}?tab=attendance${attendanceQuery ? `&${attendanceQuery}` : ''}`}
              state={{ from: location.pathname + location.search }}
              className={cx(classes.employee, classes.employeeLink)}
              title={`${displayName}: attendance and shifts`}
            >
              <EmployeeAvatar employee={employee} size={28} />
              <div className={classes.employeeText}>
                <span className={classes.employeeName}>{displayName}</span>
                <span className={classes.employeePosition}>{position}</span>
              </div>
            </Link>
          ) : (
            <div className={classes.employee}>
              <EmployeeAvatar employee={employee} size={28} />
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
          <ResizeEdge edge="start" place="before" extra />
        </Table.Td>
      )}

      {days.map((day, index) => {
        const value = shifts?.[day.key] ?? '';
        const key = `${employee.id}|${day.key}`;
        return (
          <ShiftCell
            key={day.key}
            edge={dayEdge(index, days.length)}
            employeeId={employee.id}
            dateKey={day.key}
            value={value}
            shift={shiftByCode[value]}
            isWeekend={day.isWeekend}
            isToday={day.isToday}
            options={options}
            locked={locked}
            selected={cells.selected.has(key)}
            active={cells.activeKey === key}
            editing={cells.editing?.key === key ? cells.editing : null}
            clip={cells.clip?.edges.has(key) ? cells.clip.mode : null}
            clipEdges={cells.clip?.edges.get(key)}
            handlers={cells.handlers}
          />
        );
      })}

      {totalColumns.map((col, index) => {
        const count = totals[col.key];
        const emphasis = col.textColor && count > 0 ? { color: `var(--mantine-color-${col.textColor}-6)` } : null;
        return (
          <Table.Td
            key={col.key}
            className={cx(classes.totalCell, classes.stickyTotal, index === 0 && classes.totalStart)}
            style={{ ...toneVars(col.color), ...pinRight(index, totalColumns.length), ...emphasis }}
          >
            <span className={count === 0 ? classes.zero : undefined}>{formatCount(count)}</span>
            {index === 0 && <ResizeEdge edge="end" place="after" extra />}
          </Table.Td>
        );
      })}
    </Table.Tr>
  );
}
