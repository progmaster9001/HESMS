import { apiClient } from './client';
import { API_BASE_URL } from './config';

/**
 * Employee attachments. A browser File can't travel inside JSON, so it's uploaded first and the
 * employee record stores what comes back instead: { fileId, name, size, type }.
 */
export const uploadFile = (file) => apiClient.upload('/files', file).then((body) => body.data);

/** Where a stored attachment can be viewed (the session cookie authorises it). */
export const fileUrl = (fileId) => `${API_BASE_URL}/files/${encodeURIComponent(fileId)}`;
