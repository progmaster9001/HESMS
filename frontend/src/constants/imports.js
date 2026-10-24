/**
 * The Excel imports' columns as the Import dialog lists them - the same headings, in the same
 * order, as the backend reads and its template has (backend services/importService.js).
 */
export const EMPLOYEE_IMPORT_COLUMNS = [
  { heading: 'ID No.', required: true },
  { heading: 'First Name', required: true },
  { heading: 'Middle Name' },
  { heading: 'Last Name', required: true },
  { heading: 'Suffix' },
  { heading: 'Sex' },
  { heading: 'Date of Birth' },
  { heading: 'Date Hired' },
  { heading: 'Status', required: true },
  { heading: 'Department', required: true },
  { heading: 'Position' },
  { heading: 'License No.' },
  { heading: 'License Valid Until' },
];

export const DOCTOR_IMPORT_COLUMNS = [
  { heading: 'Last Name', required: true },
  { heading: 'First Name', required: true },
  { heading: 'Middle Initial' },
  { heading: 'Title' },
  { heading: 'Specialty', required: true },
  { heading: 'Subspecialty' },
  { heading: 'Email' },
  { heading: 'Phone' },
  { heading: 'Affiliation' },
  { heading: 'Remarks' },
];
