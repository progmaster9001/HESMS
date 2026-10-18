import { DEFAULT_PRINT_SETTINGS, PAGE_MARGIN_MM, getPaper } from './printUtilsProperties';

/** Plain hex tints for paper (the screen version uses theme variables). */
export const TONE_HEX = {
  green: '#e2efda',
  red: '#fde3e3',
  yellow: '#fff2cc',
  gray: '#e7e6e6',
  grape: '#eadcf0',
  orange: '#fbe5d6',
};

/**
 * Injected only while printing: sets the paper size and hides everything on the
 * page except the print sheet (menus, modals and the other panels included).
 */
export const buildPrintCss = (paperKey) => {
  const paper = getPaper(paperKey);
  return `
@page { size: ${paper.css}; margin: ${PAGE_MARGIN_MM}mm; }
@media print {
  html, body { background: #fff !important; }
  body > *:not([data-print-root]) { display: none !important; }
}`;
};

/** How far (mm) the signatories sit above the paper's bottom edge on a one-page printout (Print Settings). */
export const signatoryBottom = (settings) => settings.signatoryBottom ?? DEFAULT_PRINT_SETTINGS.signatoryBottom;

/**
 * Rough height check (in mm): the room left on a single page (margins on every side) once everything
 * is on it, the signatories 8mm under the table included. Zero or more means they can be pinned to
 * the bottom of the page — where signatoryBottom places them. Negative: the table is long, it flows
 * onto more pages and the signatories follow the table.
 */
export function estimateSpareHeight({ settings, employeeCount, legendCount = 0, notes = '', holidayCount = 0, showRemarks = true, size, footerRowCount = 5 }) {
  // The signatures share one row (they narrow to fit, PrintPage.module.css), however many there are.
  const SIGNATORY_HEIGHT = settings.showSignatoryLabels === false ? 26 : 30; // without labels, no label line
  const signatories = SIGNATORY_HEIGHT + 8; // and the gap above them

  const header = settings.headerImage ? settings.headerImageHeight + 4 : 0;
  const heading = settings.showTitle ? 9 : 0; // "Schedule for the month of …"
  const name = settings.showTitle ? 10 : 0; // the schedule's name, above the table
  const tableHead = 13.5; // two header rows (5mm + 8mm, and the thicker outer border)
  const summaryRows = footerRowCount * 5.3; // the total rows that have something in them (up to five)
  const rows = Math.max(employeeCount, 1) * 6.4;
  // The legend above the name: the shift codes listed in three columns, ~3mm a line
  // (a long name may wrap onto a second).
  // Its label over the box: ~3.5mm.
  const legend = settings.showLegend && legendCount > 0 ? 3.5 + 3 + Math.ceil(legendCount / 3) * 3 : 0;

  // The remarks & holidays box above the table, on the right: ~3mm per line (about
  // 65 characters of notes fit across it).
  const noteLines = notes ? notes.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 65)), 0) : 0;
  // One list (the holidays, then the notes), in a box at least 20mm tall, its label over it.
  const box = showRemarks ? 3.5 + Math.max(20, 3 + (holidayCount + noteLines) * 3) : 0;
  // Above the table: the header and title, then the name. The legend (over the name) and the box (on
  // the table's corner) grow upward over the header's sides, adding room only when taller than it.
  const top = Math.max(header + heading + name, (legend ? legend + 1.5 : 0) + name, box);

  return size.height - (top + tableHead + rows + summaryRows + signatories);
}
