import { apiClient } from './client';

const unwrap = (body) => body.data;

/**
 * Excel imports (backend services/importService.js), `kind` 'employees' or 'doctors':
 *
 *   checkImport(kind, file)  → { rows, counts } - nothing saved; each row ready / exists / error
 *   runImport(kind, file)    → { rows, counts } - the ready rows saved ('imported')
 *   downloadImportTemplate(kind) - saves the blank .xlsx with the right headings
 *
 * A row: { row (the sheet's), id, name, detail (department / specialty), status, messages }.
 */
export const checkImport = (kind, file) => apiClient.upload(`/${kind}/import-sheet/check`, file).then(unwrap);
export const runImport = (kind, file) => apiClient.upload(`/${kind}/import-sheet`, file).then(unwrap);

const TEMPLATE_NAMES = { employees: 'HHESMS employees import.xlsx', doctors: 'HHESMS doctors import.xlsx' };

export async function downloadImportTemplate(kind) {
  const blob = await apiClient.getBlob(`/${kind}/import-sheet/template`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = TEMPLATE_NAMES[kind];
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
