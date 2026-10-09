import { Table } from '@mantine/core';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, formatCount, toneVars, visibleFooterRows } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

/**
 * The total rows under the table: the shift rows (Day, AM, PM, Night) that have something in them —
 * none when only one does, as it would just repeat it — then Total manpower of the day. They stay
 * at the bottom while the table scrolls (each row stacked above the ones under it).
 */
export default function ScheduleFooter({ days, footerTotals, columnTotals, showMeta, holidayOn }) {
  const rows = visibleFooterRows(footerTotals);
  return (
    <Table.Tfoot>
      {rows.map((row, rowIndex) => (
        <Table.Tr
          key={row.key}
          className={row.showColumnTotals ? classes.footerStrong : undefined}
          style={{ '--foot-offset': `calc(${rows.length - 1 - rowIndex} * var(--foot-h))` }}
        >
          {/* Label spans the ID + Employee columns (just Employee on small screens) */}
          <Table.Th colSpan={showMeta ? 2 : 1} scope="row" className={cx(classes.stickyLabel, classes.footerLabel)}>
            {row.label}
          </Table.Th>

          {days.map((day, index) => {
            const count = footerTotals[row.key][index];
            const holiday = holidayOn?.get(day.key);
            return (
              <Table.Td
                key={day.key}
                data-weekend={day.isWeekend || undefined}
                data-today={day.isToday || undefined}
                data-holiday={holiday ? true : undefined}
                style={holiday ? { '--holiday': `var(--mantine-color-${holiday.color}-6)` } : undefined}
              >
                <span className={count === 0 ? classes.zero : undefined}>{formatCount(count)}</span>
              </Table.Td>
            );
          })}

          {TOTAL_COLUMNS.map((col, index) => (
            <Table.Td
              key={col.key}
              className={cx(classes.totalCell, index === 0 && classes.totalStart)}
              style={toneVars(col.color)}
            >
              {row.showColumnTotals ? formatCount(columnTotals[col.key]) : null}
            </Table.Td>
          ))}
        </Table.Tr>
      ))}
    </Table.Tfoot>
  );
}
