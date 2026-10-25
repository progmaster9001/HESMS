import { Table } from '@mantine/core';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, dayEdge, pinRight, toneVars } from './scheduleUtils';
import { ResizeEdge } from './ShiftCell';
import classes from './ScheduleTable.module.css';

/**
 * The two header rows (sticky while the table scrolls). A holiday's day (`day.holiday`) is outlined
 * in the holiday kind's color, its name on hover. A total column is a day wide, so its heading
 * leaves out what's in brackets ("Phy. OFF (SHO, RO, AB)" → "Phy. OFF"); the whole of it shows on
 * hover.
 */
const shortLabel = (label = '') => label.replace(/\s*\([^)]*\)/g, '').trim() || label;

export default function ScheduleHeader({ days, monthLabel, columnHeaders, showMeta, showName = true, totalColumns = TOTAL_COLUMNS }) {
  return (
    <Table.Thead>
      {/* Row 1: identity columns + a label over the days and over the totals */}
      <Table.Tr className={classes.groupRow}>
        {showMeta && (
          <Table.Th rowSpan={2} className={cx(classes.headLeft, classes.stickyId)}>
            ID
            {!showName && <ResizeEdge edge="start" place="before" extra />}
          </Table.Th>
        )}
        {showName && (
          <Table.Th rowSpan={2} className={cx(classes.headLeft, classes.stickyName)} data-col="name">
            Employee
            <ResizeEdge edge="start" place="before" extra />
          </Table.Th>
        )}
        <Table.Th colSpan={days.length}>{monthLabel}</Table.Th>
        {totalColumns.length > 0 && (
          <Table.Th colSpan={totalColumns.length} className={cx(classes.totalStart, classes.stickyTotal)}>
            Totals
          </Table.Th>
        )}
      </Table.Tr>

      {/* Row 2: weekday + day number, then the Total column heads */}
      <Table.Tr className={classes.headRow}>
        {days.map((day, index) => {
          const { holiday } = day;
          const edge = dayEdge(index, days.length);
          return (
          <Table.Th
            key={day.key}
            className={classes.dayHead}
            data-col={index === 0 ? 'first-day' : undefined}
            data-weekend={day.isWeekend || undefined}
            data-today={day.isToday || undefined}
            data-holiday={holiday ? true : undefined}
            style={holiday ? { '--holiday': `var(--mantine-color-${holiday.color}-6)` } : undefined}
            title={holiday?.name}
          >
            <span className={classes.weekday}>{day.weekday}</span>
            <span className={classes.dayNumber}>{day.label}</span>
            {edge && <ResizeEdge edge={edge} />}
          </Table.Th>
          );
        })}
        {totalColumns.map((col, index) => (
          <Table.Th
            key={col.key}
            title={columnHeaders[col.key]}
            className={cx(classes.totalHeadCell, classes.stickyTotal, index === 0 && classes.totalStart)}
            style={{ ...toneVars(col.color), ...pinRight(index, totalColumns.length) }}
          >
            <span className={classes.totalHead}>
              <span className={classes.dot} />
              {shortLabel(columnHeaders[col.key])}
            </span>
            {index === 0 && <ResizeEdge edge="end" place="after" extra />}
          </Table.Th>
        ))}
      </Table.Tr>
    </Table.Thead>
  );
}
