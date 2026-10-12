import ExcelJS from 'exceljs';
import { badRequest } from './httpErrors.js';

/**
 * Excel files for the employee and doctor imports (services/importService.js): reading an uploaded
 * workbook's first sheet into rows by column heading, and writing the blank template people fill in.
 *
 * A sheet's first row is its headings; they're matched loosely ("Date of Birth", "date of birth",
 * "DateOfBirth" are the same column - see keyOf), in any order, and columns nobody asked for are
 * ignored. Blank rows are skipped.
 */

/** A heading as a key: lower-case letters and digits only. */
export const keyOf = (heading) =>
  String(heading ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const pad = (n) => String(n).padStart(2, '0');

/**
 * A cell's value as plain data: text (trimmed), a number, a Date, or null when empty. Formulas give
 * their result; rich text and links their text.
 */
function plain(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return plain(value.result);
    if (Array.isArray(value.richText)) return plain(value.richText.map((part) => part.text).join(''));
    if ('text' in value) return plain(value.text);
    if ('error' in value) return null;
    return null;
  }
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  return value;
}

/**
 * Reads an uploaded .xlsx: `{ columns: Set of heading keys, rows: [{ row, cells: { key: value } }] }`
 * with `row` the sheet's row number (as people see it in Excel). Throws 400 for a file that isn't
 * one.
 */
export async function readSheet(buffer) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw badRequest('That file isn\'t an Excel workbook (.xlsx). Save it from Excel as "Excel Workbook" and try again.');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw badRequest('That workbook has no sheets.');

  const headings = new Map(); // column number → key
  sheet.getRow(1).eachCell({ includeEmpty: false }, (cell, column) => {
    const key = keyOf(plain(cell.value));
    if (key) headings.set(column, key);
  });

  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (sheetRow, number) => {
    if (number === 1) return;
    const cells = {};
    let filled = false;
    for (const [column, key] of headings) {
      const value = plain(sheetRow.getCell(column).value);
      if (value !== null) filled = true;
      cells[key] = value;
    }
    if (filled) rows.push({ row: number, cells });
  });
  return { columns: new Set(headings.values()), rows };
}

/** The first of `names` (heading keys) the row has a value under, or null. */
export const cellOf = (cells, names) => {
  for (const name of names) if (cells[name] !== null && cells[name] !== undefined) return cells[name];
  return null;
};

/** A cell as text ('' when empty); numbers as written, without a trailing ".0". */
export const textOf = (value) => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return dateOf(value).value ?? '';
  return String(value).trim();
};

/**
 * A date cell as 'YYYY-MM-DD': `{ value }`, or `{ error }` for one that can't be read. A real date
 * cell is taken whatever it's displayed as (Excel keeps the date itself, at midnight UTC). Text is
 * read month first, as written in the Philippines: 10/27/1979 (or 1/5/1990); 1979-10-27 works too.
 */
export function dateOf(value) {
  if (value === null || value === undefined || value === '') return { value: '' };
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return { error: 'is not a date' };
    return { value: `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}` };
  }
  const text = String(value).trim();
  const monthFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const yearFirst = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (!monthFirst && !yearFirst) return { error: 'write it as month/day/year, e.g. 10/27/1979' };
  const [y, m, d] = monthFirst
    ? [monthFirst[3], monthFirst[1], monthFirst[2]].map(Number)
    : [yearFirst[1], yearFirst[2], yearFirst[3]].map(Number);
  if (m < 1 || m > 12) return { error: `has no month ${m} - write it as month/day/year, e.g. 10/27/1979` };
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return { error: 'is not a real date' };
  return { value: `${y}-${pad(m)}-${pad(d)}` };
}

/**
 * A blank template: the headings in bold on a frozen first row, sized to fit, `date` columns
 * formatted as dates, and a second sheet "How to fill in" with one line per column.
 *
 *   columns: [{ heading, width, date?, note }]
 */
export async function templateOf(sheetName, columns) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map((column) => ({
    header: column.heading,
    width: column.width,
    style: column.date ? { numFmt: 'mm/dd/yyyy' } : column.text ? { numFmt: '@' } : {},
  }));
  sheet.getRow(1).font = { bold: true };

  const help = workbook.addWorksheet('How to fill in');
  help.columns = [
    { header: 'Column', width: 18 },
    { header: 'What to put', width: 90 },
  ];
  help.getRow(1).font = { bold: true };
  for (const column of columns) help.addRow([column.heading, column.note]);
  help.addRow([]);
  help.addRow(['', 'One person per row, under the headings on the first sheet. Only the first sheet is read.']);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
