import { useEffect, useMemo } from 'react';
import { fileUrl } from '../api/files';

/**
 * A URL to preview an attachment: an object URL for a File picked this edit (revoked on cleanup),
 * or the API's URL for one already stored ({ fileId, name, size, type }).
 */
export function useObjectUrl(file) {
  const isLocal = file instanceof Blob;
  const url = useMemo(() => {
    if (isLocal) return URL.createObjectURL(file);
    return file?.fileId ? fileUrl(file.fileId) : null;
  }, [file, isLocal]);
  useEffect(() => () => isLocal && url && URL.revokeObjectURL(url), [url, isLocal]);
  return url;
}
