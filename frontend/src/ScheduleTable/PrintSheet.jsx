import { nameWithMiddleInitial } from '../EmployeeManagement/employeeUtils';
import { PrintHeader, PrintSignatories } from '../PrintSettings/PrintPage';
import { getSheetSize, printName } from './printUtilsProperties';
import { TOTAL_COLUMNS } from './scheduleConfig';
import { formatCount, positionAsOf, suffixOf, visibleFooterRows, withSuffix } from './scheduleUtils';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import { TONE_HEX, estimateFitsOnePage } from './printUtils';
import classes from './PrintSheet.module.css';

/**
 * The paper version of the schedule: header image, then "Schedule for the month of October 2026,
 * 1–15" (the period lighter) and the schedule's name above the table on the left (both with Print
 * Settings' showTitle), the table — numbered rows, each employee's position under their name when
 * `showPositions` (Print Settings' default, or the schedule's own choice), and only the total rows
 * that have something in them — then the legend (the shift codes
 * this schedule uses, when Print Settings' showLegend is on), the schedule's notes, and the signatories (built per schedule — see scheduleUtils.js's buildSignatories). Used both by the print-preview scaling and the real print.
 * No Mantine dependency on purpose, so it prints the same in any theme.
 */
export default function PrintSheet({ schedule, settings, signatories, positions = [], notes = '', showPositions = true }) {
  const {
    department, monthLabel, days, employees, shifts, shiftByCode,
    rowTotals, footerTotals, columnTotals, columnHeaders,
  } = schedule;

  // The codes that actually appear in this schedule, in the shift code list's order.
  const used = new Set(employees.flatMap((employee) => days.map((day) => shifts[employee.id]?.[day.key]).filter(Boolean)));
  const legend = settings.showLegend ? Object.values(shiftByCode).filter((shift) => used.has(shift.code)) : [];

  // Only the total rows worth showing (see visibleFooterRows): no empty ones, and just the manpower
  // row when a single shift row would only repeat it.
  const footerRows = visibleFooterRows(footerTotals);
  const span = days.length > 0 ? `${days[0].day}–${days[days.length - 1].day}` : '';

  const size = getSheetSize(settings.paper);
  const pinned = estimateFitsOnePage({ settings, employeeCount: employees.length, legendCount: legend.length, notes, size, footerRowCount: footerRows.length });

  return (
    <div className={classes.sheet} data-pinned={pinned || undefined}>
      <PrintHeader settings={settings} />

      {settings.showTitle && (
        <>
          <div className={classes.sheetTitle}>
            <h1>
              Schedule for the month of {monthLabel}, <span className={classes.titlePeriod}>{span}</span>
            </h1>
          </div>
          <div className={classes.scheduleName}>{schedule.name || `${department?.name ?? 'Department'} shift schedule`}</div>
        </>
      )}

      <table className={classes.grid}>
        <colgroup>
          <col style={{ width: '8mm' }} />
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
            <th rowSpan={2}>No.</th>
            <th rowSpan={2}>ID</th>
            <th rowSpan={2}>Name</th>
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
              <td colSpan={3 + days.length + TOTAL_COLUMNS.length} className={classes.emptyRow}>
                No employees in this department.
              </td>
            </tr>
          )}

          {employees.map((employee, index) => (
            <tr key={employee.id}>
              <td className={classes.idCell}>{index + 1}</td>
              <td className={classes.idCell}>{employee.idNo}</td>
              <td className={classes.employeeCell}>
                <span className={classes.employeeName}>
                  {withSuffix(
                    printName(nameWithMiddleInitial(employee), settings.employeeNameCase),
                    suffixOf(positions, positionAsOf(employee, days[days.length - 1]?.key))
                  )}
                </span>
                {showPositions && <span className={classes.employeePosition}>{positionAsOf(employee, days[days.length - 1]?.key)}</span>}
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
          {footerRows.map((row) => (
            <tr key={row.key} className={row.showColumnTotals ? classes.footerStrong : undefined}>
              <th colSpan={3} scope="row" className={classes.footerLabel}>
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

      {legend.length > 0 && (
        <div className={classes.legend}>
          <div className={classes.legendTitle}>Legend</div>
          <div className={classes.legendItems}>
            {legend.map((shift) => (
              <div key={shift.code} className={classes.legendItem}>
                <span className={classes.legendCode} style={{ backgroundColor: shift.background, color: shift.color }}>
                  {shift.code}
                </span>
                <span className={classes.legendName}>
                  {shift.name}
                  {shift.ranges?.length > 0 && <span className={classes.legendTime}> · {shift.ranges.map(formatRange).join(' / ')}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* The schedule's notes: under the legend, or under the table when there's no legend. */}
      {notes && (
        <div className={classes.notes}>
          <div className={classes.notesTitle}>Notes</div>
          <div className={classes.notesText}>{notes}</div>
        </div>
      )}

      <div className={classes.sheetFooter}>
        <PrintSignatories
          signatories={signatories}
          showLabels={settings.showSignatoryLabels !== false}
          nameCase={settings.signatoryNameCase}
        />
      </div>
    </div>
  );
}
