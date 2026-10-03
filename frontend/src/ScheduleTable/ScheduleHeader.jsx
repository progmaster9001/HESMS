import { Table } from '@mantine/core';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, toneVars } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

export default function ScheduleHeader({ days, monthLabel, columnHeaders, showMeta }) {
  return (
    <Table.Thead>
      {/* Row 1: identity columns + a label over the days and over the totals */}
      <Table.Tr className={classes.groupRow}>
        {showMeta && (
          <Table.Th rowSpan={2} className={cx(classes.headLeft, classes.stickyId)}>
            ID
          </Table.Th>
        )}
        <Table.Th rowSpan={2} className={cx(classes.headLeft, classes.stickyName)}>
          Employee
        </Table.Th>
        <Table.Th colSpan={days.length}>{monthLabel}</Table.Th>
        <Table.Th colSpan={TOTAL_COLUMNS.length} className={classes.totalStart}>
          Totals
        </Table.Th>
      </Table.Tr>

      {/* Row 2: weekday + day number, then the Total column heads */}
      <Table.Tr className={classes.headRow}>
        {days.map((day) => (
          <Table.Th
            key={day.key}
            className={classes.dayHead}
            data-weekend={day.isWeekend || undefined}
            data-today={day.isToday || undefined}
          >
            <span className={classes.weekday}>{day.weekday}</span>
            <span className={classes.dayNumber}>{day.label}</span>
          </Table.Th>
        ))}
        {TOTAL_COLUMNS.map((col, index) => (
          <Table.Th
            key={col.key}
            title={columnHeaders[col.key]}
            className={cx(classes.totalHeadCell, index === 0 && classes.totalStart)}
            style={toneVars(col.color)}
          >
            <span className={classes.totalHead}>
              <span className={classes.dot} />
              {columnHeaders[col.key]}
            </span>
          </Table.Th>
        ))}
      </Table.Tr>
    </Table.Thead>
  );
}
