import { calculateAge, employmentType, formatDate, formatMobileNumber, lengthOfService } from './employeeUtils';

/**
 * The Employees list's export: each employee's basic info as a PDF or an Excel (.xlsx) file. The
 * PDF and Excel libraries are only loaded when a file is made (they're large).
 */

/** The columns exported, in order: [header, value(employee, context), width in characters]. */
export const EXPORT_COLUMNS = [
  ['ID No.', (e) => e.idNo ?? '', 10],
  ['Last name', (e) => e.lastName ?? '', 16],
  ['First name', (e) => e.firstName ?? '', 16],
  ['Middle name', (e) => e.middleName ?? '', 14],
  ['Sex', (e) => e.sex ?? '', 8],
  ['Date of birth', (e) => formatDate(e.dateOfBirth), 13],
  ['Age', (e) => calculateAge(e.dateOfBirth) ?? '', 5],
  ['Department', (e, { departmentName }) => departmentName(e.departmentId), 18],
  ['Position', (e) => e.position ?? '', 20],
  ['Date hired', (e) => formatDate(e.dateHired), 13],
  ['Length of service', (e) => lengthOfService(e.dateHired), 16],
  ['Employment', (e) => employmentType(e.dateHired) ?? '', 12],
  ['Status', (e) => e.status ?? '', 12],
  ['Mobile number', (e) => formatMobileNumber(e.mobileNumber), 14],
  ['Gmail', (e) => e.email ?? '', 24],
  ['Address', (e) => e.address ?? '', 30],
];

/**
 * The employees to export: in the departments ticked (`departmentIds`; `noDepartment` for anyone
 * without one), with the statuses ticked (none ticked = all), the employment type and sex chosen
 * ('all' for any) and matching `search` (name, ID, position or address) — by department, then name.
 */
export function selectForExport(employees, { departmentIds, noDepartment, statuses, employment, sex, search }, departmentOrder) {
  const departments = new Set(departmentIds);
  const wanted = new Set(statuses);
  const text = search.trim().toLowerCase();
  const rank = new Map(departmentOrder.map((id, i) => [id, i]));
  return employees
    .filter((e) => (e.departmentId ? departments.has(e.departmentId) : noDepartment))
    .filter((e) => wanted.size === 0 || wanted.has(e.status))
    .filter((e) => employment === 'all' || employmentType(e.dateHired) === employment)
    .filter((e) => sex === 'all' || e.sex === sex)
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
export async function exportExcel(employees, context, { title }) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const header = EXPORT_COLUMNS.map(([name]) => ({ value: name, fontWeight: 'bold', backgroundColor: '#E9ECEF' }));
  const rows = employees.map((e) =>
    EXPORT_COLUMNS.map(([, value]) => {
      const v = value(e, context);
      return v === '' ? null : { value: v, type: typeof v === 'number' ? Number : String };
    })
  );
  await writeExcelFile([header, ...rows], {
    sheet: title.slice(0, 31),
    columns: EXPORT_COLUMNS.map(([, , width]) => ({ width })),
    stickyRowsCount: 1,
    orientation: 'landscape',
  }).toFile(`employees-${fileStamp()}.xlsx`);
}

/** A landscape PDF of `employees`, downloaded: a title, what's included, then the table. */
export async function exportPdf(employees, context, { title, subtitle }) {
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
    head: [['No.', ...EXPORT_COLUMNS.map(([name]) => name)]],
    body: employees.map((e, i) => [i + 1, ...EXPORT_COLUMNS.map(([, value]) => String(value(e, context)))]),
    styles: { fontSize: 6.5, cellPadding: 1.2, overflow: 'linebreak', valign: 'middle' },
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
