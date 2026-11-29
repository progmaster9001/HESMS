import { calculateAge, employmentEnd, employmentLabel, formatDate, formatMobileNumber, serviceLength } from './employeeUtils';

/**
 * The Employees list's export: each employee's basic info as a PDF or an Excel (.xlsx) file. The
 * PDF and Excel libraries are only loaded when a file is made (they're large).
 */

/**
 * The columns always exported, in order: [header, value(employee, context), width in characters,
 * kind] — kind 'money' for peso amounts (a number in Excel, "PHP 1,234.00" in the PDF).
 */
export const EXPORT_COLUMNS = [
  ['ID No.', (e) => e.idNo ?? '', 10],
  ['Last name', (e) => e.lastName ?? '', 16],
  ['First name', (e) => e.firstName ?? '', 16],
  ['Middle name', (e) => e.middleName ?? '', 14],
  ['Suffix', (e) => e.nameSuffix ?? '', 7],
  ['Sex', (e) => e.sex ?? '', 8],
  ['Date of birth', (e) => formatDate(e.dateOfBirth), 13],
  ['Age', (e) => calculateAge(e.dateOfBirth) ?? '', 5],
  ['Department', (e, { departmentName }) => departmentName(e.departmentId), 18],
  ['Position', (e) => e.position ?? '', 20],
  ['PRC license', (e) => e.licenseNumber ?? '', 13],
  ['Valid until', (e) => formatDate(e.licenseValidUntil), 13],
  ['Date hired', (e) => formatDate(e.dateHired), 13],
  ['Length of service', (e, { statuses }) => serviceLength(e, statuses), 16],
  ['Employment', (e, { statuses }) => employmentLabel(e, statuses) ?? '', 12],
  ['Status', (e) => e.status ?? '', 12],
  // The day their employment ended: their status's effective date, for a status that ends it (Resigned, say).
  ['Date resigned', (e, { statuses }) => (employmentEnd(e, statuses) ? formatDate(e.statusDate) : ''), 13],
  ['Mobile number', (e) => formatMobileNumber(e.mobileNumber), 14],
  ['Gmail', (e) => e.email ?? '', 24],
  ['Address', (e) => e.address ?? '', 30],
];

/**
 * With "Salary": their position's salary classification, where their pay comes from (that classification, or
 * a salary set for them), and the monthly amount and daily rate they're actually paid.
 */
const SALARY_COLUMNS = [
  ['Salary classification', (e, { salaryOf }) => salaryOf(e)?.name ?? '', 20],
  ['Salary source', (e, { salaryOf }) => ({ override: 'Custom salary', classification: 'Position classification' })[salaryOf(e)?.source] ?? '', 22],
  ['Monthly salary', (e, { salaryOf }) => positiveOr(salaryOf(e)?.amount), 14, 'money'],
  ['Daily rate', (e, { salaryOf }) => positiveOr(salaryOf(e)?.dailyRate), 12, 'money'],
];

/** With "Leave credits": what they have left (their credits less the leave shifts scheduled) and have used. */
const LEAVE_COLUMNS = [
  ['Leave credits left', (e, { leaveOf }) => leaveOf(e).left, 12],
  ['Leave credits used', (e, { leaveOf }) => leaveOf(e).used, 12],
];

const positiveOr = (n) => (Number(n) > 0 ? Number(n) : '');

/** The columns for this export: the basic info, then the optional groups (before the contact details). */
export function exportColumns({ salary = false, leave = false } = {}) {
  const at = EXPORT_COLUMNS.findIndex(([name]) => name === 'Mobile number');
  return [...EXPORT_COLUMNS.slice(0, at), ...(salary ? SALARY_COLUMNS : []), ...(leave ? LEAVE_COLUMNS : []), ...EXPORT_COLUMNS.slice(at)];
}

/** Whole years since they were hired (null without a hire date). */
export function yearsOfService(dateHired, today = new Date()) {
  if (!dateHired) return null;
  const hired = new Date(`${dateHired}T00:00:00`);
  if (Number.isNaN(hired.getTime())) return null;
  let years = today.getFullYear() - hired.getFullYear();
  if (today.getMonth() < hired.getMonth() || (today.getMonth() === hired.getMonth() && today.getDate() < hired.getDate())) years -= 1;
  return years;
}

/** The years-of-service choices: 'any', 'under1' (less than a year), or a minimum ('5' = 5 years or more). */
export const SERVICE_OPTIONS = [
  { value: 'any', label: 'Any length of service' },
  { value: 'under1', label: 'Less than a year' },
  ...[1, 2, 3, 5, 10, 15, 20, 25, 30].map((n) => ({ value: String(n), label: `${n} year${n === 1 ? '' : 's'} or more` })),
];

const serviceMatches = (dateHired, service) => {
  if (service === 'any') return true;
  const years = yearsOfService(dateHired);
  if (years === null) return false;
  return service === 'under1' ? years < 1 : years >= Number(service);
};

/**
 * The employees to export: in the departments ticked (`departmentIds`; `noDepartment` for anyone
 * without one), with the statuses ticked (none ticked = all), the employment type and sex chosen
 * ('all' for any) and matching `search` (name, ID, position or address) — by department, then name.
 */
export function selectForExport(employees, { departmentIds, noDepartment, statuses, employment, sex, service = 'any', search }, departmentOrder, statusList = []) {
  const departments = new Set(departmentIds);
  const wanted = new Set(statuses);
  const text = search.trim().toLowerCase();
  const rank = new Map(departmentOrder.map((id, i) => [id, i]));
  return employees
    .filter((e) => (e.departmentId ? departments.has(e.departmentId) : noDepartment))
    .filter((e) => wanted.size === 0 || wanted.has(e.status))
    .filter((e) => employment === 'all' || employmentLabel(e, statusList) === employment)
    .filter((e) => sex === 'all' || e.sex === sex)
    .filter((e) => serviceMatches(e.dateHired, service))
    .filter((e) => !text || [e.name, e.idNo, e.position, e.address].some((v) => (v ?? '').toLowerCase().includes(text)))
    .sort(
      (a, b) =>
        (rank.get(a.departmentId) ?? Infinity) - (rank.get(b.departmentId) ?? Infinity) ||
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
    );
}

const fileStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** An .xlsx file of `employees`, downloaded: a header row (frozen), then one row each. */
export async function exportExcel(employees, context, { title, columns = EXPORT_COLUMNS }) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const header = columns.map(([name]) => ({ value: name, fontWeight: 'bold', backgroundColor: '#E9ECEF' }));
  const rows = employees.map((e) =>
    columns.map(([, value, , kind]) => {
      const v = value(e, context);
      if (v === '' || v === null || v === undefined) return null;
      if (kind === 'money') return { value: v, type: Number, format: '#,##0.00' };
      return { value: v, type: typeof v === 'number' ? Number : String };
    })
  );
  await writeExcelFile([header, ...rows], {
    sheet: title.slice(0, 31),
    columns: columns.map(([, , width]) => ({ width })),
    stickyRowsCount: 1,
    orientation: 'landscape',
  }).toFile(`employees-${fileStamp()}.xlsx`);
}

/** A landscape PDF of `employees`, downloaded: a title, what's included, then the table. */
export async function exportPdf(employees, context, { title, subtitle, columns = EXPORT_COLUMNS }) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 10, 14);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(90);
  doc.text(doc.splitTextToSize(subtitle, 277), 10, 20);
  doc.setTextColor(0);
  autoTable(doc, {
    startY: 26,
    margin: { left: 10, right: 10 },
    head: [['No.', ...columns.map(([name]) => name)]],
    body: employees.map((e, i) => [
      i + 1,
      ...columns.map(([, value, , kind]) => {
        const v = value(e, context);
        // The PDF's built-in fonts have no peso sign, so amounts read "PHP 1,234.00".
        if (kind === 'money') return v === '' ? '' : `PHP ${Number(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        return String(v ?? '');
      }),
    ]),
    // More columns, smaller print, so it still fits across the page.
    styles: { fontSize: columns.length > 22 ? 5.5 : 6.5, cellPadding: 1.2, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: [233, 236, 239], textColor: 20, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 250] },
    columnStyles: { 0: { cellWidth: 8, halign: 'right' } },
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(7);
      doc.setTextColor(120);
      doc.text(`Page ${page}`, doc.internal.pageSize.getWidth() - 10, doc.internal.pageSize.getHeight() - 6, { align: 'right' });
      doc.setTextColor(0);
    },
  });
  doc.save(`employees-${fileStamp()}.pdf`);
}
