import { Table } from '@mantine/core';
import { FOOTER_ROWS, TOTAL_COLUMNS } from './scheduleConfig';
import { cx, formatCount, toneVars } from './scheduleUtils';
import classes from './ScheduleTable.module.css';

export default function ScheduleFooter({ days, footerTotals, columnTotals, showMeta }) {
  return (
    <Table.Tfoot>
      {FOOTER_ROWS.map((row) => (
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
