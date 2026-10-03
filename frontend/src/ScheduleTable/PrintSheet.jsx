import { PrintHeader, PrintSignatories } from '../PrintSettings/PrintPage';
import { getSheetSize } from './printUtilsProperties';
import { FOOTER_ROWS, TOTAL_COLUMNS } from './scheduleConfig';
import { formatCount, positionAsOf, suffixOf, withSuffix } from './scheduleUtils';
import { TONE_HEX, estimateFitsOnePage } from './printUtils';
import classes from './PrintSheet.module.css';

/**
 * The paper version of the schedule: header image, title, the table, and the
 * signatories (built per schedule — see scheduleUtils.js's buildSignatories). Used both by the print-preview scaling and the real print.
 * No Mantine dependency on purpose, so it prints the same in any theme.
 */
export default function PrintSheet({ schedule, rangeLabel, settings, signatories, positions = [] }) {
  const {
    department, monthLabel, days, employees, shifts, shiftByCode,
    rowTotals, footerTotals, columnTotals, columnHeaders,
  } = schedule;

  const size = getSheetSize(settings.paper);
  const pinned = estimateFitsOnePage({ settings, employeeCount: employees.length, size });

  return (
    <div className={classes.sheet} data-pinned={pinned || undefined}>
      <PrintHeader settings={settings} />

      {settings.showTitle && (
        <div className={classes.sheetTitle}>
          <h1>{schedule.name || `${department?.name ?? 'Department'} shift schedule`}</h1>
          <p>{rangeLabel}</p>
        </div>
      )}

      <table className={classes.grid}>
        <colgroup>
          <col style={{ width: '14mm' }} />
          <col style={{ width: '42mm' }} />
          {days.map((day) => (
            <col key={day.key} />
          ))}
          {TOTAL_COLUMNS.map((col) => (
            <col key={col.key} style={{ width: '15mm' }} />
          ))}
        </colgroup>

        <thead>
          <tr>
            <th rowSpan={2}>ID</th>
            <th rowSpan={2} className={classes.left}>
              Employee
            </th>
            <th colSpan={days.length} className={classes.monthHead}>
              {monthLabel}
            </th>
            <th colSpan={TOTAL_COLUMNS.length} className={classes.totalsHead}>
              Totals
            </th>
          </tr>
          <tr>
            {days.map((day) => (
              <th key={day.key} className={classes.dayHead} data-weekend={day.isWeekend || undefined}>
                <span className={classes.weekday}>{day.weekday}</span>
                <span>{day.day}</span>
              </th>
            ))}
            {TOTAL_COLUMNS.map((col) => (
              <th key={col.key} className={classes.totalHead} style={{ backgroundColor: TONE_HEX[col.color] }}>
                {columnHeaders[col.key]}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {employees.length === 0 && (
            <tr>
              <td colSpan={2 + days.length + TOTAL_COLUMNS.length} className={classes.emptyRow}>
                No employees in this department.
              </td>
            </tr>
          )}

          {employees.map((employee) => (
            <tr key={employee.id}>
              <td className={classes.idCell}>{employee.idNo}</td>
              <td className={classes.employeeCell}>
                <span className={classes.employeeName}>
                  {withSuffix(employee.name, suffixOf(positions, positionAsOf(employee, days[days.length - 1]?.key)))}
                </span>
                <span className={classes.employeePosition}>{positionAsOf(employee, days[days.length - 1]?.key)}</span>
              </td>

              {days.map((day) => {
                const code = shifts[employee.id]?.[day.key] ?? '';
                const shift = shiftByCode[code];
                return (
                  <td
                    key={day.key}
                    className={classes.codeCell}
                    data-weekend={day.isWeekend || undefined}
                    style={shift ? { backgroundColor: shift.background, color: shift.color } : undefined}
                  >
                    {code}
                  </td>
                );
              })}

              {TOTAL_COLUMNS.map((col) => {
                const count = rowTotals[employee.id]?.[col.key] ?? 0;
                return (
                  <td
                    key={col.key}
                    className={classes.totalCell}
                    style={{
                      backgroundColor: TONE_HEX[col.color],
                      color: col.textColor && count > 0 ? '#c92a2a' : undefined,
                    }}
                  >
                    {formatCount(count)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>

        <tfoot>
          {FOOTER_ROWS.map((row) => (
            <tr key={row.key} className={row.showColumnTotals ? classes.footerStrong : undefined}>
              <th colSpan={2} scope="row" className={classes.footerLabel}>
                {row.label}
              </th>
              {days.map((day, index) => (
                <td key={day.key} className={classes.footerCell} data-weekend={day.isWeekend || undefined}>
                  {formatCount(footerTotals[row.key][index])}
                </td>
              ))}
              {TOTAL_COLUMNS.map((col) => (
                <td key={col.key} className={classes.totalCell} style={{ backgroundColor: TONE_HEX[col.color] }}>
                  {row.showColumnTotals ? formatCount(columnTotals[col.key]) : null}
                </td>
              ))}
            </tr>
          ))}
        </tfoot>
      </table>

      <div className={classes.sheetFooter}>
        <PrintSignatories signatories={signatories} />
      </div>
    </div>
  );
}
