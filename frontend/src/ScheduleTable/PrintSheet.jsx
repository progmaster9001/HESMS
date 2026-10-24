import { PrintHeader, PrintSignatories } from '../PrintSettings/PrintPage';
import { PAGE_MARGIN_MM, SHEET_SAFETY_MM, getSheetSize } from './printUtilsProperties';

import { MONTHS, TOTAL_COLUMNS } from './scheduleConfig';
import { formatCount, rosterLineOf, visibleFooterRows } from './scheduleUtils';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import { TONE_HEX, estimateSpareHeight, signatoryBottom } from './printUtils';
import { HOLIDAY_PRINT_LINE, holidaysByDate } from '../constants/holidays';
import { APP_VERSION } from '../constants/brand';
import classes from './PrintSheet.module.css';

/** The day this build was made (vite.config.js), MM/DD/YYYY. */
const BUILD_DATE = import.meta.env.VITE_BUILD_DATE ?? '';

const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' → 'MM/DD/YYYY'. */
const usDate = (dateKey) => `${dateKey.slice(5, 7)}/${dateKey.slice(8, 10)}/${dateKey.slice(0, 4)}`;
/**
 * The page footer's height when printing (mm): the bottom page margin keeps this much on every page
 * for the notes at the bottom (the confidentiality note, the version and print time).
 */
const FOOTER_MM = 9;

/** A CSS string (for `content:`): quotes and backslashes escaped, each line break a new line. */
const cssString = (lines) => `"${lines.map((line) => line.replace(/[\\"]/g, '\\$&')).join('\\A ')}"`;

/**
 * The notes at the bottom of every printed page, in the page's bottom margin (CSS page-margin boxes,
 * Chrome / Edge 131 and newer): left and right, light and italic, so they take no room on the page.
 */
const pageFooterCss = (left, right) => {
  const box = 'white-space: pre; font: italic 6.5pt/1.3 Inter, "Segoe UI", Roboto, sans-serif; color: #777; vertical-align: bottom; padding-bottom: 2.8mm;';
  return `@page {
  @bottom-left { content: ${cssString(left)}; ${box} text-align: left; }
  @bottom-right { content: ${cssString(right)}; ${box} text-align: right; }
}`;
};

/**
 * The schedule's dates at the top right of every printed page, in the page's top margin (a page-margin
 * box, like the footer): light and italic, taking no room on the page.
 */
const pageHeaderCss = (lines) =>
  `@page {
  @top-right { content: ${cssString(lines)}; white-space: pre; font: italic 6.5pt/1.3 Inter, "Segoe UI", Roboto, sans-serif; color: #777; vertical-align: top; text-align: right; padding-top: 3.2mm; }
}`;

/** A saved moment as '10/19/2026 9:14 AM' (date, then time). */
const dateTime = (iso) => {
  const d = new Date(iso);
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()} ${d.getHours() % 12 || 12}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};

/** When it's printed: '10:47 PM 10/17/2026'. */
const printedAt = (now) =>
  `${now.getHours() % 12 || 12}:${pad(now.getMinutes())} ${now.getHours() < 12 ? 'AM' : 'PM'} ${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;

/**
 * The paper version of the schedule: header image, then "Schedule for the month of October 2026,
 * 1–15" (the period lighter) and the schedule's name above the table on the left (both with Print
 * Settings' showTitle), the table — numbered rows, each employee's position under their name when
 * `showPositions` (Print Settings' default, or the schedule's own choice), and only the total rows
 * that have something in them — then the signatories (built per schedule — see scheduleUtils.js's
 * buildSignatories). Just above the table: the legend over the schedule's name on the left (the shift
 * codes this schedule uses, when Print Settings' showLegend is on), and the holidays & notes box on
 * the right, sitting on the table's top right corner. Used both by the print-preview scaling and the
 * real print (`forPrint`: SchedulePrint).
 * No Mantine dependency on purpose, so it prints the same in any theme.
 */
export default function PrintSheet({ schedule, settings, signatories, positions = [], notes = '', showPositions = true, manpowerOnly = false, showRemarks = true, holidays = [], createdAt = '', updatedAt = '', forPrint = false }) {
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
  // row when a single shift row would only repeat it. `manpowerOnly` (the Print dialog): just that row,
  // without the Total Day / AM / PM / Night Shift ones.
  const footerRows = visibleFooterRows(footerTotals).filter((row) => !manpowerOnly || row.showColumnTotals);
  const span = days.length > 0 ? `${days[0].day}–${days[days.length - 1].day}` : '';

  // Holidays in the period (unless Print Settings leaves them off): listed in the box at the top,
  // each marked with a dot in its kind's color, and their day heading outlined in that color (wider
  // than the grid lines, so it wins every shared edge).
  const holidayOn = holidaysByDate(settings.showHolidays === false ? [] : holidays, days);
  const periodHolidays = [...holidayOn.values()].sort((a, b) => a.date.localeCompare(b.date));
  const outline = (dateKey) => {
    const holiday = holidayOn.get(dateKey);
    return holiday ? { border: `0.6mm solid ${HOLIDAY_PRINT_LINE[holiday.type]}` } : undefined;
  };
  const noteLines = notes ? notes.split('\n').map((line) => line.trim()).filter(Boolean) : [];

  const size = getSheetSize(settings.paper);
  const spare = estimateSpareHeight({
    settings,
    employeeCount: employees.length,
    legendCount: legend.length,
    notes,
    holidayCount: periodHolidays.length,
    showRemarks,
    size,
    footerRowCount: footerRows.length,
  });
  // On one page the signatories sit at the bottom: the sheet reaches down into the page's bottom
  // margin (to SHEET_SAFETY_MM above the paper's edge — or above the page footer, when printing one)
  // and they sit Print Settings' signatoryBottom above the edge — never higher than the room the
  // page has left, so they stay under the table.
  const pinned = spare >= 0;
  // The notes at the bottom (the confidentiality note, the version and print time: Print Settings'
  // "Show confidentiality note"). Printed, they're every page's footer, in the bottom page margin
  // (FOOTER_MM of it kept on a one-page printout); on screen, drawn in the sheet's bottom corners.
  // Either way they take no room of the sheet's.
  const showNote = settings.showConfidentialNote !== false;
  const footerRoom = forPrint && showNote ? FOOTER_MM : 0;
  const reach = PAGE_MARGIN_MM - footerRoom; // how far the sheet reaches into the bottom margin
  const lift = pinned
    ? Math.min(Math.max(0, signatoryBottom(settings) - SHEET_SAFETY_MM - footerRoom), Math.floor(spare + reach))
    : 0;
  const noteLeft = [confidential, 'Reproduction and Distribution of this form prohibited unless permitted by management.'];
  const noteRight = [`v.: ${APP_VERSION} Build Date: ${BUILD_DATE}`, `Date Time Printed: ${printedAt(new Date())}`];
  // At the top right (Print Settings' "Show date created and updated"): when the schedule was made
  // and last saved.
  const dateLines =
    settings.showDates !== false && createdAt
      ? [`Date created: ${dateTime(createdAt)}`, `Date updated: ${dateTime(updatedAt || createdAt)}`]
      : [];

  return (
    <div
      className={classes.sheet}
      data-pinned={pinned || undefined}
      style={{ '--signatory-lift': lift, '--bottom-margin': `${reach}mm`, '--into-margin': `calc(${PAGE_MARGIN_MM - SHEET_SAFETY_MM} * var(--mm))` }}
    >
      {/* Printing a pinned sheet: the bottom page margin is only the footer's (or none), the sheet
          takes the rest of that room. */}
      {pinned && forPrint && <style>{`@page { margin-bottom: ${footerRoom}mm; }`}</style>}
      {forPrint && showNote && <style>{pageFooterCss(noteLeft, noteRight)}</style>}
      {forPrint && dateLines.length > 0 && <style>{pageHeaderCss(dateLines)}</style>}
      {/* On screen, the dates printed in every page's top margin. */}
      {!forPrint && dateLines.length > 0 && (
        <div className={classes.headNotes}>
          {dateLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      {/* The header image and the title, centered. */}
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

      {/* Just above the table: on the left the legend, then the schedule's name; on the right, on the
          table's top right corner, a box listing the period's holidays, then the schedule's notes
          (always there, empty when there are none). Each box has its label over its top
          left corner. */}
      <div className={classes.aboveTable}>
        <div className={classes.aboveLeft}>
          {legend.length > 0 && (
            <div className={classes.legendWrap}>
              <div className={classes.boxLabel}>Legend (Shift Code/Time Range)</div>
              <div className={classes.legendBox}>
                {/* "• D - 8AM–5PM": each code with its times when it has any, else its name. */}
                <ul className={classes.legendList}>
                  {legend.map((shift) => (
                    <li key={shift.code}>
                      <b>{shift.code}</b> - {shift.ranges.length > 0 ? shift.ranges.map(formatRange).join(' / ') : shift.name}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {settings.showTitle && (
            <div className={classes.scheduleName}>{schedule.name || `${department?.name ?? 'Department'} shift schedule`}</div>
          )}
        </div>
        {/* Left out with `showRemarks` off (the Print dialog). */}
        {showRemarks && (
          <div className={classes.infoWrap}>
            <div className={classes.boxLabel}>Remarks and Holidays</div>
            <div className={classes.infoBox}>
              {(noteLines.length > 0 || periodHolidays.length > 0) && (
                <ul className={classes.infoList}>
                  {periodHolidays.map((holiday) => (
                    <li key={holiday.date}>
                      {usDate(holiday.date)} - {holiday.name}
                    </li>
                  ))}
                  {noteLines.map((line, index) => (
                    <li key={`note-${index}`}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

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
            <th rowSpan={2} className={classes.identityHead}>
              Name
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
              <th key={day.key} className={classes.dayHead} data-weekend={day.isWeekend || undefined} style={outline(day.key)}>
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
              <td className={classes.employeeCell}>
                <span className={classes.employeeName}>{line.printName}</span>
                {showPositions && <span className={classes.employeePosition}>{line.position}</span>}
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
            );
          })}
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


      <div className={classes.sheetFooter}>
        <PrintSignatories signatories={signatories} showLabels={settings.showSignatoryLabels !== false} />
        {/* On screen, the notes printed in every page's footer: the confidentiality note on the left,
            the version and build date, then when it was printed, on the right. */}
        {showNote && !forPrint && (
          <div className={classes.footNotes}>
            <div>
              {noteLeft.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
            <div className={classes.printStamp}>
              {noteRight.map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
