import { PrintHeader, PrintSignatories } from '../PrintSettings/PrintPage';
import { PAGE_MARGIN_MM, SHEET_SAFETY_MM, getSheetSize } from './printUtilsProperties';

/** Room kept under a one-page printout's signatories for the confidentiality note (mm). */
const NOTE_ROOM_MM = 6;
import { MONTHS, TOTAL_COLUMNS } from './scheduleConfig';
import { formatCount, rosterLineOf, visibleFooterRows } from './scheduleUtils';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import { TONE_HEX, estimateSpareHeight, signatoryBottom } from './printUtils';
import { HOLIDAY_PRINT_LINE, holidayType, holidaysByDate } from '../constants/holidays';
import classes from './PrintSheet.module.css';

/**
 * The paper version of the schedule: header image, then "Schedule for the month of October 2026,
 * 1–15" (the period lighter) and the schedule's name above the table on the left (both with Print
 * Settings' showTitle), the table — numbered rows, each employee's position under their name when
 * `showPositions` (Print Settings' default, or the schedule's own choice), and only the total rows
 * that have something in them — then the signatories (built per schedule — see scheduleUtils.js's
 * buildSignatories). Beside the header image and title: the legend at the top left (the shift codes
 * this schedule uses, when Print Settings' showLegend is on) and the holidays & notes box at the top
 * right. Used both by the print-preview scaling and the real print (`forPrint`: SchedulePrint).
 * No Mantine dependency on purpose, so it prints the same in any theme.
 */
export default function PrintSheet({ schedule, settings, signatories, positions = [], notes = '', showPositions = true, holidays = [], forPrint = false }) {
  const {
    department, monthLabel, days, employees, shifts, shiftByCode,
    rowTotals, footerTotals, columnTotals, columnHeaders, employeeLines, timesByCode, year, month, period,
  } = schedule;
  // At the bottom left: "*confidential* SCHEDULE OCTOBER 2026_1ST HALF".
  const confidential = `*confidential* SCHEDULE ${(MONTHS[month] ?? '').toUpperCase()} ${year ?? ''}_${period === 2 ? '2ND' : '1ST'} HALF`;
  // Each row's ID, name and position as kept on the schedule (rosterLineOf).
  const lineOf = rosterLineOf(employeeLines, days[days.length - 1]?.key, positions, settings);

  // The codes that actually appear in this schedule, in the shift code list's order.
  const used = new Set(employees.flatMap((employee) => days.map((day) => shifts[employee.id]?.[day.key]).filter(Boolean)));
  // Each with its times for this schedule's department and sub-departments.
  const legend = settings.showLegend
    ? Object.values(shiftByCode)
        .filter((shift) => used.has(shift.code))
        .map((shift) => ({ ...shift, ranges: timesByCode?.[shift.code] ?? shift.ranges ?? [] }))
    : [];

  // Only the total rows worth showing (see visibleFooterRows): no empty ones, and just the manpower
  // row when a single shift row would only repeat it.
  const footerRows = visibleFooterRows(footerTotals);
  const span = days.length > 0 ? `${days[0].day}–${days[days.length - 1].day}` : '';

  // Holidays in the period (unless Print Settings leaves them off): listed in the box at the top,
  // each marked with a dot in its kind's color. Their day column is outlined in that color, heading to
  // the last totals row; the cells themselves stay as they are.
  const holidayOn = holidaysByDate(settings.showHolidays === false ? [] : holidays, days);
  const periodHolidays = [...holidayOn.values()].sort((a, b) => a.date.localeCompare(b.date));
  const holidayLine = (dateKey) => {
    const holiday = dateKey && holidayOn.get(dateKey);
    return holiday ? `0.4mm solid ${HOLIDAY_PRINT_LINE[holiday.type]}` : null;
  };
  // The borders of the cell in day column `index` (-1: the cell just before the days). A thin
  // collapsed border shared with a cell of the same width goes to the one on the left, so the
  // cell before a holiday colors its right border too.
  const outline = (index, { top = false, bottom = false } = {}) => {
    const own = holidayLine(days[index]?.key);
    const next = holidayLine(days[index + 1]?.key);
    if (!own && !next) return undefined;
    return {
      ...(own && { borderLeft: own, borderRight: own, ...(top && { borderTop: own }), ...(bottom && { borderBottom: own }) }),
      ...(next && { borderRight: next }),
    };
  };
  const hasBox = periodHolidays.length > 0 || Boolean(notes);

  const size = getSheetSize(settings.paper);
  const spare = estimateSpareHeight({
    settings,
    employeeCount: employees.length,
    legendCount: legend.length,
    notes,
    holidayCount: periodHolidays.length,
    size,
    footerRowCount: footerRows.length,
  });
  // On one page the signatories sit at the bottom: the sheet reaches down into the page's bottom
  // margin (to SHEET_SAFETY_MM above the paper's edge) and they sit Print Settings' signatoryBottom
  // above the edge — never higher than the room the page has left, so they stay under the table.
  const pinned = spare >= 0;
  // With the confidentiality note, they stay above it.
  const showNote = settings.showConfidentialNote !== false;
  const lift = pinned
    ? Math.min(Math.max(showNote ? NOTE_ROOM_MM : 0, signatoryBottom(settings) - SHEET_SAFETY_MM), Math.floor(spare + PAGE_MARGIN_MM))
    : 0;

  return (
    <div
      className={classes.sheet}
      data-pinned={pinned || undefined}
      style={{ '--signatory-lift': lift, '--bottom-margin': `${PAGE_MARGIN_MM}mm`, '--into-margin': `calc(${PAGE_MARGIN_MM - SHEET_SAFETY_MM} * var(--mm))` }}
    >
      {/* Printing a pinned sheet: no bottom page margin, the sheet takes that room instead. */}
      {pinned && forPrint && <style>{'@page { margin-bottom: 0; }'}</style>}
      {/* The header image and the title, centered; at the top right, beside them, a box with the
          period's holidays and the schedule's notes (when there are any); at the top left, the legend. */}
      <div className={classes.top} data-boxed={hasBox || legend.length > 0 || undefined}>
        {legend.length > 0 && (
          <div className={classes.legendBox}>
            <div className={classes.infoTitle}>Legend</div>
            <div className={classes.legendGrid}>
              {legend.map((shift) => (
                <div key={shift.code} className={classes.legendItem}>
                  <span className={classes.legendCode} style={{ backgroundColor: shift.background, color: shift.color }}>
                    {shift.code}
                  </span>
                  {/* Its times when it has any, else its name. */}
                  <span className={classes.legendName}>{shift.ranges.length > 0 ? shift.ranges.map(formatRange).join(' / ') : shift.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className={classes.topMain}>
          <PrintHeader settings={settings} />
          {settings.showTitle && (
            <div className={classes.sheetTitle}>
              <h1>
                Schedule for the month of {monthLabel}, <span className={classes.titlePeriod}>{span}</span>
              </h1>
            </div>
          )}
        </div>
        {hasBox && (
          <div className={classes.infoBox}>
            {periodHolidays.length > 0 && (
              <div className={classes.infoSection}>
                <div className={classes.infoTitle}>Holidays</div>
                {periodHolidays.map((holiday) => (
                  <div key={holiday.date} className={classes.holidayLine}>
                    <span className={classes.holidaySwatch} style={{ backgroundColor: HOLIDAY_PRINT_LINE[holiday.type] }} />
                    <span>
                      <b>{Number(holiday.date.slice(8))}</b> {holiday.name}{' '}
                      <span className={classes.holidayType}>({holidayType(holiday.type).short})</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            {notes && (
              <div className={classes.infoSection}>
                <div className={classes.infoTitle}>Notes</div>
                <div className={classes.notesText}>{notes}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {settings.showTitle && (
        <div className={classes.scheduleName}>{schedule.name || `${department?.name ?? 'Department'} shift schedule`}</div>
      )}

      <table className={classes.grid}>
        <colgroup>
          <col style={{ width: '8mm' }} />
          <col style={{ width: '14mm' }} />
          <col style={{ width: '60mm' }} />
          {days.map((day) => (
            <col key={day.key} />
          ))}
          {TOTAL_COLUMNS.map((col) => (
            <col key={col.key} style={{ width: '12mm' }} />
          ))}
        </colgroup>

        <thead>
          <tr>
            <th rowSpan={2} className={classes.identityHead}>
              No.
            </th>
            <th rowSpan={2} className={classes.identityHead}>
              ID
            </th>
            <th rowSpan={2} className={classes.identityHead} style={outline(-1)}>
              Name
            </th>
            {/* With the first day a holiday, Name's right border (both header rows) is its color; the
                month band keeps a black edge (a double border wins a tie, and shows as a single line
                this thin). */}
            <th
              colSpan={days.length}
              className={classes.monthHead}
              style={holidayLine(days[0]?.key) ? { borderLeft: '0.25mm double #000' } : undefined}
            >
              {monthLabel}
            </th>
            <th colSpan={TOTAL_COLUMNS.length} className={classes.totalsHead}>
              Totals
            </th>
          </tr>
          <tr>
            {days.map((day, dayIndex) => (
              <th key={day.key} className={classes.dayHead} data-weekend={day.isWeekend || undefined} style={outline(dayIndex, { top: true })}>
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

          {employees.map((employee, index) => {
            const line = lineOf(employee);
            return (
            <tr key={employee.id}>
              <td className={classes.idCell}>{index + 1}</td>
              <td className={classes.idCell}>{line.idNo}</td>
              <td className={classes.employeeCell} style={outline(-1)}>
                <span className={classes.employeeName}>{line.printName}</span>
                {showPositions && <span className={classes.employeePosition}>{line.position}</span>}
              </td>

              {days.map((day, dayIndex) => {
                const code = shifts[employee.id]?.[day.key] ?? '';
                const shift = shiftByCode[code];
                return (
                  <td
                    key={day.key}
                    className={classes.codeCell}
                    data-weekend={day.isWeekend || undefined}
                    style={{
                      ...(shift && { backgroundColor: shift.background, color: shift.color }),
                      ...outline(dayIndex, { bottom: footerRows.length === 0 && index === employees.length - 1 }),
                    }}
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
            );
          })}
        </tbody>

        <tfoot>
          {footerRows.map((row, rowIndex) => (
            <tr key={row.key} className={row.showColumnTotals ? classes.footerStrong : undefined}>
              <th colSpan={3} scope="row" className={classes.footerLabel} style={outline(-1)}>
                {row.label}
              </th>
              {days.map((day, index) => (
                <td
                  key={day.key}
                  className={classes.footerCell}
                  data-weekend={day.isWeekend || undefined}
                  style={outline(index, { bottom: rowIndex === footerRows.length - 1 })}
                >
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
        <PrintSignatories signatories={signatories} showLabels={settings.showSignatoryLabels !== false} />
        {showNote && (
          <div className={classes.confidential}>
            <div>{confidential}</div>
            <div>Reproduction and Distribution of this form prohibited unless permitted by management.</div>
          </div>
        )}
      </div>
    </div>
  );
}
