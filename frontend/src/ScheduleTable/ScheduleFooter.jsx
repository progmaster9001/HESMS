import { Table } from '@mantine/core';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { cx, formatCount, toneVars, visibleFooterRows } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

/**
 * The total rows under the table: the shift rows (Day, AM, PM, Night) that have something in them —
 * none when only one does, as it would just repeat it — then Total manpower of the day.
 */
export default function ScheduleFooter({ days, footerTotals, columnTotals, showMeta }) {
  return (
    <Table.Tfoot>
      {visibleFooterRows(footerTotals).map((row) => (
        <Table.Tr key={row.key} className={row.showColumnTotals ? classes.footerStrong : undefined}>
          {/* Label spans the ID + Employee columns (just Employee on small screens) */}
          <Table.Th colSpan={showMeta ? 2 : 1} scope="row" className={cx(classes.stickyLabel, classes.footerLabel)}>
            {row.label}
          </Table.Th>

          {days.map((day, index) => {
            const count = footerTotals[row.key][index];
            return (
              <Table.Td
                key={day.key}
                data-weekend={day.isWeekend || undefined}
                data-today={day.isToday || undefined}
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
