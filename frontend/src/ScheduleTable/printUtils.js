import { PAGE_MARGIN_MM, getPaper } from './printUtilsProperties';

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

/**
 * Rough height check (in mm) used to decide whether the signatories can be pinned
 * to the bottom of a single page. If the table is long, it just flows onto more
 * pages and the signatories follow the table.
 */
export function estimateFitsOnePage({ settings, employeeCount, legendCount = 0, notes = '', holidayCount = 0, size, footerRowCount = 5 }) {
  // The signatures share one row (they narrow to fit, PrintPage.module.css), however many there are.
  const SIGNATORY_HEIGHT = settings.showSignatoryLabels === false ? 26 : 30; // without labels, no label line
  const signatories = SIGNATORY_HEIGHT + 8 + 10; // the gap above them, and their lift off the page bottom

  const header = settings.headerImage ? settings.headerImageHeight + 4 : 0;
  const heading = settings.showTitle ? 9 : 0; // "Schedule for the month of …"
  const name = settings.showTitle ? 10 : 0; // the schedule's name, above the table
  const tableHead = 15; // two header rows
  const summaryRows = footerRowCount * 5.8; // the total rows that have something in them (up to five)
  const rows = Math.max(employeeCount, 1) * 8;
  // The legend box at the top left: a heading, then one shift code per line.
  const legend = settings.showLegend && legendCount > 0 ? 7 + legendCount * 3.6 : 0;

  // The holidays & notes box beside the header and title: a heading per part, ~3mm per line (about
  // 55 characters of notes fit across it).
  const noteLines = notes ? notes.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 55)), 0) : 0;
  const box = (holidayCount ? 4 + holidayCount * 3 : 0) + (noteLines ? 4 + noteLines * 3 : 0) + (holidayCount || noteLines ? 5 : 0);
  const top = Math.max(header + heading, box, legend);

  return top + name + tableHead + rows + summaryRows + signatories <= size.height;
}
