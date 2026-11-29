import mongoose from 'mongoose';
import { notFound, validationError } from '../lib/httpErrors.js';
import { isObjectId, toObjectId } from '../lib/validation.js';

/**
 * Employee attachments (ID pictures, compliance documents) in MongoDB GridFS, bucket
 * `attachments`. An upload returns the metadata the employee record stores in place of the
 * browser File: { fileId, name, size, type }.
 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** What the frontend's file pickers accept: images and PDFs. */
export const isAllowedType = (mimetype = '') => mimetype.startsWith('image/') || mimetype === 'application/pdf';

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'attachments' });

/** A file name safe to store and echo back (no paths or control characters). */
const cleanName = (name = 'file') =>
  (name.split(/[\\/]/).pop() || 'file').replace(/[\u0000-\u001f\u007f"]/g, '').slice(0, 255) || 'file';

export async function storeFile({ buffer, originalname, mimetype }, { uploadedBy }) {
  if (!buffer?.length) throw validationError({ file: 'Choose a file to upload.' }, 'Unable to upload file.');
  if (!isAllowedType(mimetype)) throw validationError({ file: 'Only images and PDF files can be attached.' }, 'Unable to upload file.');

  const name = cleanName(originalname);
  const upload = bucket().openUploadStream(name, { metadata: { contentType: mimetype, uploadedBy: String(uploadedBy) } });
  await new Promise((resolve, reject) => {
    upload.on('finish', resolve).on('error', reject);
    upload.end(buffer);
  });
  return { fileId: String(upload.id), name, size: buffer.length, type: mimetype };
}

/** The stored file's info and a read stream, or a 404. */
export async function openFile(id) {
  if (!isObjectId(id)) throw notFound('File');
  const [file] = await bucket().find({ _id: toObjectId(id) }).toArray();
  if (!file) throw notFound('File');
  return { file, stream: bucket().openDownloadStream(file._id) };
}

/** A stored file's { fileId, name, size, type } as GridFS recorded it, or null when there's no such file. */
export async function describeFile(id) {
  if (!isObjectId(id)) return null;
  const [file] = await bucket().find({ _id: toObjectId(id) }).toArray();
  if (!file) return null;
  return { fileId: String(file._id), name: file.filename, size: file.length, type: file.metadata?.contentType ?? '' };
}

/** Which of `ids` are stored files. */
export async function existingFileIds(ids) {
  const valid = ids.filter(isObjectId);
  if (valid.length === 0) return new Set();
  const files = await bucket().find({ _id: { $in: valid.map(toObjectId) } }, { projection: { _id: 1 } }).toArray();
  return new Set(files.map((f) => String(f._id)));
}

/** Deletes stored files; ids that are already gone are ignored. */
export async function deleteFiles(ids) {
  for (const id of new Set(ids.map(String))) {
    try {
      await bucket().delete(toObjectId(id));
    } catch (error) {
      if (!/FileNotFound|not found/i.test(error.message)) throw error;
    }
  }
}

/** Every file id an employee record references. */
export function employeeFileIds(employee) {
  const docs = employee.complianceDocs ?? {};
  return [
    employee.idPicture?.fileId,
    ...Object.values(typeof docs.toObject === 'function' ? docs.toObject() : docs).map((f) => f?.fileId),
    ...(employee.otherAttachments ?? []).map((a) => a.file?.fileId),
  ]
    .filter(Boolean)
    .map(String);
}
