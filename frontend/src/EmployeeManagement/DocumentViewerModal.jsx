import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Group, Loader, Stack, Text } from '@mantine/core';
import { fetchFileBlob } from '../api/files';
import Modal from '../components/Modal';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './DocumentViewerModal.module.css';
import { STATUS_COLORS } from '../theme/status';

/**
 * Views an employee attachment (an image or a PDF) inside the app, with Download and Open in new
 * tab underneath. `file` is a File picked this edit, or a stored one ({ fileId, name, size, type });
 * `title` defaults to the file's name.
 *
 *   <DocumentViewerModal file={doc} opened={viewing} onClose={() => setViewing(false)} />
 */
export default function DocumentViewerModal({ file, title, opened, onClose }) {
  return (
    <Modal
      opened={opened && Boolean(file)}
      onClose={onClose}
      title={
        <Text fw={600} truncate title={title ?? file?.name}>
          {title ?? file?.name}
        </Text>
      }
      styles={{ title: { minWidth: 0 } }}
      centered
      radius="lg"
      size="xl"
    >
      {/* Mounted only while open, so each opening loads (and later frees) its own copy. */}
      {opened && file && <DocumentView file={file} />}
    </Modal>
  );
}

const isPdf = (file) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name ?? '');
const isImage = (file) => (file.type ?? '').startsWith('image/');
// Most phone browsers (Android's especially) can't show a PDF inside a page at all.
const canShowPdfInline = () => window.navigator.pdfViewerEnabled !== false;

function DocumentView({ file }) {
  const { url, error } = useDocumentUrl(file);

  if (error) {
    return (
      <Alert color={STATUS_COLORS.danger} variant="light" radius="md">
        {error}
      </Alert>
    );
  }
  if (!url) {
    return (
      <Group justify="center" py="xl">
        <Loader size="sm" />
      </Group>
    );
  }

  return (
    <Stack gap="md">
      {isImage(file) ? (
        <img src={url} alt={file.name} className={classes.image} />
      ) : isPdf(file) && canShowPdfInline() ? (
        <iframe src={url} title={file.name} className={classes.frame} />
      ) : (
        <div className={classes.noPreview}>
          <Text fw={600}>{isPdf(file) ? "This browser can't show PDFs inside the app" : 'No preview for this file type'}</Text>
          <Text size="sm" c="dimmed">
            Open it in a new tab or download it instead.
          </Text>
        </div>
      )}

      <Group justify="flex-end" gap="xs">
        <Button component="a" href={url} download={file.name} variant="default">
          Download
        </Button>
        <Button component="a" href={url} target="_blank" rel="noreferrer">
          Open in new tab
        </Button>
      </Group>
    </Stack>
  );
}

/** An object URL for the file: straight from a picked File, or fetched for a stored one. */
function useDocumentUrl(file) {
  const local = file instanceof Blob;
  const localUrl = useMemo(() => (local ? URL.createObjectURL(file) : null), [file, local]);
  useEffect(() => () => localUrl && URL.revokeObjectURL(localUrl), [localUrl]);

  const [remote, setRemote] = useState({ url: null, error: '' });
  useEffect(() => {
    if (local) return undefined;
    const controller = new AbortController();
    let url = null;
    fetchFileBlob(file.fileId, { signal: controller.signal })
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setRemote({ url, error: '' });
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') setRemote({ url: null, error: getErrorMessage(error) });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, local]);

  return local ? { url: localUrl, error: '' } : remote;
}
