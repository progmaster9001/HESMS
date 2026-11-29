import { apiClient } from '../api/client';

/**
 * Where a doctor's photo goes: the same stored-file service the employee attachments use (GridFS,
 * backend/services/fileService.js). Showing a stored photo needs nothing here — doctorAvatar.jsx
 * uses the employee area's useObjectUrl and DocumentViewerModal, which already know how to fetch it.
 *
 *   uploadDoctorPhoto(file)  → { fileId, name, size, type }   (what the doctor record keeps as `photo`)
 */

// ASSUMED: the upload route is POST /files (multipart, field "file") answering { data: { fileId, … } }.
// Check it against how the employee area uploads an ID picture.
export async function uploadDoctorPhoto(file) {
  const form = new FormData();
  form.append('file', file);
  const body = await apiClient.post('/files', form);
  return body.data;
}
