import { Table } from '@mantine/core';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, dayEdge, formatCount, toneVars, visibleFooterRows } from './scheduleUtils';
import { FootEdge, ResizeEdge } from './ShiftCell';
import classes from './ScheduleTable.module.css';

/**
 * The total rows under the table: the shift rows (Day, AM, PM, Night) that have something in them —
 * none when only one does, as it would just repeat it — then Total manpower of the day. They stay
 * at the bottom while the table scrolls (each row stacked above the ones under it).
 */
export default function ScheduleFooter({ days, footerTotals, columnTotals, showMeta, showName = true, totalColumns = TOTAL_COLUMNS, hidden = false }) {
  const rows = visibleFooterRows(footerTotals);
  // The label spans the ID and Employee columns, whichever are shown.
  const labelSpan = Math.max(1, (showMeta ? 1 : 0) + (showName ? 1 : 0));

  // Hidden (dragged down, useDayResize): a thin bar along the bottom, to drag them back up.
  if (hidden) {
    return (
      <Table.Tfoot>
        <Table.Tr className={classes.footCollapsed}>
          <Table.Th colSpan={labelSpan + days.length + totalColumns.length} className={classes.footBar}>
            <FootEdge />
          </Table.Th>
        </Table.Tr>
      </Table.Tfoot>
    );
  }

  return (
    <Table.Tfoot>
      {rows.map((row, rowIndex) => (
        <Table.Tr
          key={row.key}
          className={row.showColumnTotals ? classes.footerStrong : undefined}
          style={{ '--foot-offset': `calc(${rows.length - 1 - rowIndex} * var(--foot-h))` }}
        >
          {/* Label spans the ID + Employee columns, whichever are shown */}
          <Table.Th colSpan={labelSpan} scope="row" className={cx(classes.stickyLabel, classes.footerLabel)} title={row.label}>
            {row.label}
            {rowIndex === 0 && <FootEdge />}
          </Table.Th>

          {days.map((day, index) => {
            const count = footerTotals[row.key][index];
            return (
              <Table.Td
                key={day.key}
                className={classes.dayFoot}
                data-weekend={day.isWeekend || undefined}
                data-today={day.isToday || undefined}
              >
                <span className={count === 0 ? classes.zero : undefined}>{formatCount(count)}</span>
                {dayEdge(index, days.length) && <ResizeEdge edge={dayEdge(index, days.length)} />}
                {rowIndex === 0 && <FootEdge />}
              </Table.Td>
            );
          })}

          {totalColumns.map((col, index) => (
            <Table.Td
              key={col.key}
              className={cx(classes.totalCell, index === 0 && classes.totalStart)}
              style={toneVars(col.color)}
            >
              {row.showColumnTotals ? formatCount(columnTotals[col.key]) : null}
              {rowIndex === 0 && <FootEdge />}
            </Table.Td>
          ))}
        </Table.Tr>
      ))}
    </Table.Tfoot>
  );
}
