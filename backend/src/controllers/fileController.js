import { COMPLIANCE_DOC_KEYS } from '../lib/domain.js';
import { notFound, validationError } from '../lib/httpErrors.js';
import { Employee } from '../models/index.js';
import { departmentScope } from '../services/common.js';
import { openFile, storeFile } from '../services/fileService.js';

/** POST /files (multipart, field "file") → { data: { fileId, name, size, type } } */
export async function uploadFile(req, res) {
  if (!req.file) throw validationError({ file: 'Choose a file to upload.' }, 'Unable to upload file.');
  res.status(201).json({ data: await storeFile(req.file, { uploadedBy: req.user._id }) });
}

/**
 * GET /files/:id — streams a stored attachment. Images and PDFs display inline; the response is
 * sandboxed (no scripts, no same-origin access) so an uploaded SVG or PDF can't act on the API's
 * origin.
 */
export async function downloadFile(req, res) {
  const opened = await openFile(req.params.id);
  await assertMayOpen(req.user, opened.file);
  sendStoredFile(res, opened);
}

/**
 * Department-limited users only open files of employees in their departments — or a file they
 * uploaded themselves that isn't on anyone yet (attached in a form not saved yet). A file id is
 * no secret (ids are partly sequential), so this is checked, not assumed.
 */
async function assertMayOpen(user, file) {
  const scope = await departmentScope(user);
  if (!scope) return;
  const id = file._id;
  const paths = ['idPicture.fileId', 'otherAttachments.file.fileId', ...COMPLIANCE_DOC_KEYS.map((key) => `complianceDocs.${key}.fileId`)];
  const owners = await Employee.find({ $or: paths.map((path) => ({ [path]: id })) }, { departmentId: 1 }).lean();
  if (owners.length === 0 && file.metadata?.uploadedBy === String(user._id)) return;
  if (!owners.some((e) => scope.has(String(e.departmentId ?? '')))) throw notFound('File');
}

/** Streams a stored file with safe headers (shared with an employee's photo, see employeeController). */
export function sendStoredFile(res, { file, stream }) {
  const type = file.metadata?.contentType || 'application/octet-stream';
  const inline = type.startsWith('image/') || type === 'application/pdf';
  res.set({
    'Content-Type': type,
    'Content-Length': String(file.length),
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
    'Cache-Control': 'private, max-age=3600',
  });
  stream.on('error', (error) => res.destroy(error));
  stream.pipe(res);
}
