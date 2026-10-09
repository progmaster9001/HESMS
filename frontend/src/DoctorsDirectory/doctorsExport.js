import { formatDay, qualificationCategoryLabel, statusLabel } from './credentialRules';
import { affiliationOf, doctorName } from './doctorsService';

/**
 * The Doctors Directory's exports: a PDF report and an Excel (.xlsx) workbook of the doctors given
 * (the directory's current filter, every page). Built in the browser with the libraries the app
 * already uses for the employee export (jsPDF + jspdf-autotable, write-excel-file), loaded only
 * when a file is made.
 */

const stamp = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A credential's line for a report cell: its number and validity, then its status. */
function credentialText(entry, { withNumber = true } = {}) {
  const { credential, status } = entry;
  if (!credential) return statusLabel('notProvided');
  const until = credential.expirationDate ? `valid until ${formatDay(credential.expirationDate)}` : 'no expiration date on file';
  return [withNumber ? credential.number || 'No number on file' : null, until, statusLabel(status)].filter(Boolean).join('\n');
}

function qualificationText(entry) {
  const { credential, status } = entry;
  if (!credential) return statusLabel('notProvided');
  return [
    credential.designation,
    credential.category === 'residency' ? 'Training record' : qualificationCategoryLabel(credential.category),
    credential.issuingOrganization,
    statusLabel(status),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * A landscape A4 PDF: the hospital's name, the title, when it was made and what it covers, then one
 * row per doctor (headers repeat on each page; long names wrap), page numbers at the foot.
 */
export async function exportDoctorsPdf(rows, { hospitalName, scope }) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margin = 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(hospitalName || 'Hospital', margin, 15);
  doc.setFontSize(11);
  doc.text('Doctors Directory — Credentials Report', margin, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  doc.text(`Generated ${new Date().toLocaleString()} · ${scope}`, margin, 26);
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 30,
    margin: { left: margin, right: margin, bottom: 14 },
    showHead: 'everyPage',
    head: [['No.', 'Doctor', 'Specialty', 'Board qualification', 'PhilHealth accreditation', 'PRC license', 'BLS', 'ACLS', 'Overall']],
    body: rows.map(({ doctor, summary }, i) => [
      i + 1,
      `${doctorName(doctor)}\n${doctor.id} · ${affiliationOf(doctor.affiliation).label}`,
      [doctor.specialty, doctor.subspecialty].filter(Boolean).join('\n'),
      qualificationText(summary.byType.qualification),
      credentialText(summary.byType.philhealth),
      credentialText(summary.byType.prc),
      credentialText(summary.byType.bls, { withNumber: false }),
      credentialText(summary.byType.acls, { withNumber: false }),
      statusLabel(summary.overall),
    ]),
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.6, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [233, 236, 239], textColor: 20, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 249, 250] },
    columnStyles: {
      0: { cellWidth: 9, halign: 'right' },
      1: { cellWidth: 46 },
      2: { cellWidth: 26 },
      3: { cellWidth: 36 },
      4: { cellWidth: 34 },
      5: { cellWidth: 34 },
      6: { cellWidth: 26 },
      7: { cellWidth: 26 },
      8: { cellWidth: 'auto', fontStyle: 'bold' },
    },
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(7);
      doc.setTextColor(120);
      doc.text(`Page ${page}`, doc.internal.pageSize.getWidth() - margin, doc.internal.pageSize.getHeight() - 7, { align: 'right' });
      doc.setTextColor(0);
    },
  });
  doc.save(`doctors-directory-${stamp()}.pdf`);
}

/** A 'YYYY-MM-DD' as an Excel date (no time-zone shift), or null. */
const excelDate = (key) => (key ? { value: new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10))), type: Date, format: 'mmm d, yyyy' } : null);
const textCell = (value) => (value ? { value: String(value), type: String } : null);

/** The workbook's columns: [header, cell(row), width]. */
const COLUMNS = [
  ['Doctor ID', ({ doctor }) => textCell(doctor.id), 11],
  ['Doctor Name', ({ doctor }) => textCell([doctor.lastName, [doctor.firstName, doctor.middleInitial].filter(Boolean).join(' ')].filter(Boolean).join(', ')), 30],
  ['Professional Title', ({ doctor }) => textCell(doctor.title), 12],
  ['Specialty', ({ doctor }) => textCell(doctor.specialty), 20],
  ['Subspecialty', ({ doctor }) => textCell(doctor.subspecialty), 18],
  ['Affiliation Status', ({ doctor }) => textCell(affiliationOf(doctor.affiliation).label), 14],
  ['Board Qualification', ({ summary }) => textCell(summary.byType.qualification.credential?.designation), 22],
  ['Qualification Type', ({ summary }) => textCell(qualificationCategoryLabel(summary.byType.qualification.credential?.category)), 18],
  ['Board Issuing Organization', ({ summary }) => textCell(summary.byType.qualification.credential?.issuingOrganization), 28],
  ['Board Qualification Status', ({ summary }) => textCell(statusLabel(summary.byType.qualification.status)), 20],
  ['PhilHealth Accreditation Number', ({ summary }) => textCell(summary.byType.philhealth.credential?.number), 22],
  ['PhilHealth Expiration Date', ({ summary }) => excelDate(summary.byType.philhealth.credential?.expirationDate), 16],
  ['PhilHealth Status', ({ summary }) => textCell(statusLabel(summary.byType.philhealth.status)), 18],
  ['PRC License Number', ({ summary }) => textCell(summary.byType.prc.credential?.number), 18],
  ['PRC Expiration Date', ({ summary }) => excelDate(summary.byType.prc.credential?.expirationDate), 16],
  ['PRC Status', ({ summary }) => textCell(statusLabel(summary.byType.prc.status)), 18],
  ['BLS Status', ({ summary }) => textCell(statusLabel(summary.byType.bls.status)), 18],
  ['BLS Expiration Date', ({ summary }) => excelDate(summary.byType.bls.credential?.expirationDate), 16],
  ['ACLS Status', ({ summary }) => textCell(statusLabel(summary.byType.acls.status)), 18],
  ['ACLS Expiration Date', ({ summary }) => excelDate(summary.byType.acls.credential?.expirationDate), 16],
  ['Overall Credential Status', ({ summary }) => textCell(statusLabel(summary.overall)), 22],
  ['Administrative Remarks', ({ doctor }) => textCell(doctor.remarks), 40],
];

/** A genuine .xlsx: a frozen header row, one row per doctor, dates as Excel dates. */
export async function exportDoctorsExcel(rows) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const header = COLUMNS.map(([name]) => ({ value: name, fontWeight: 'bold', backgroundColor: '#E9ECEF' }));
  const data = rows.map((row) => COLUMNS.map(([, cell]) => cell(row)));
  await writeExcelFile([header, ...data], {
    sheet: 'Doctors',
    columns: COLUMNS.map(([, , width]) => ({ width })),
    stickyRowsCount: 1,
    orientation: 'landscape',
  }).toFile(`doctors-directory-${stamp()}.xlsx`);
}
