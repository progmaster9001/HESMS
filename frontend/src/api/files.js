import { apiClient } from './client';
import { API_BASE_URL } from './config';

/**
 * Employee attachments. A browser File can't travel inside JSON, so it's uploaded first and the
 * employee record stores what comes back instead: { fileId, name, size, type }.
 */
export const uploadFile = (file) => apiClient.upload('/files', file).then((body) => body.data);

/** Where a stored attachment can be viewed (the session cookie authorises it). */
export const fileUrl = (fileId) => `${API_BASE_URL}/files/${encodeURIComponent(fileId)}`;

/**
 * A stored attachment's bytes, as a Blob. The in-app viewer shows this through an object URL:
 * the API serves files sandboxed (see the backend's fileController), and browsers won't render a
 * sandboxed PDF inside a frame.
 */
export const fetchFileBlob = (fileId, options) => apiClient.getBlob(`/files/${encodeURIComponent(fileId)}`, options);

/**
 * An employee's ID picture for avatars, or null when they have none. Viewable by anyone who can
 * see the employee's name (unlike other attachments). The file id in the query changes whenever
 * the picture is replaced, so a cached old picture is never shown.
 */
export const employeePhotoUrl = (employee) =>
  employee?.id && employee.idPicture?.fileId
    ? `${API_BASE_URL}/employees/${encodeURIComponent(employee.id)}/photo?v=${encodeURIComponent(employee.idPicture.fileId)}`
    : null;
