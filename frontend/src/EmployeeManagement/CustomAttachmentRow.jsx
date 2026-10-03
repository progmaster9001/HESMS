import { useState } from 'react';
import { ActionIcon, FileButton, Group, Text, Tooltip } from '@mantine/core';
import { EyeIcon, PaperclipIcon, TrashIcon } from '../ShiftCodeManager/Icons';
import DocumentViewerModal from './DocumentViewerModal';
import { fileNamedAfter, formatFileSize } from './employeeUtils';
import { useObjectUrl } from './useObjectUrl';

const ACCEPT = 'image/*,.pdf';

/**
 * One "additional document" (anything outside the standard compliance list — see
 * AttachmentField for that one). Its name is set when it's added (AddDocumentModal) and can't be
 * changed; the file can be viewed or replaced (a replacement is renamed after the document too).
 * `onRemove` is expected to confirm first.
 */
export default function CustomAttachmentRow({ label, file, onFileChange, onRemove }) {
  const url = useObjectUrl(file);
  const [viewing, setViewing] = useState(false);
  const name = label.trim() || 'Untitled document';

  return (
    <Group align="center" wrap="nowrap" gap="sm">
      <PaperclipIcon width={14} height={14} style={{ flex: 'none', opacity: 0.6 }} />
      {/* The file is named after the document (see fileNamedAfter), so its name says both. */}
      <Text size="sm" fw={500} truncate title={file?.name ?? name} style={{ flex: 1, minWidth: 0 }}>
        {file ? file.name : name}
        <Text span size="xs" fw={400} c="dimmed">
          {' · '}
          {file ? formatFileSize(file.size) : 'No file attached'}
        </Text>
      </Text>

      <Group gap={4} wrap="nowrap">
        {file && (
          <Tooltip label="View">
            {/* Opens the in-app viewer; a link so it still works while the form is disabled. */}
            <ActionIcon
              component="a"
              href={url}
              target="_blank"
              rel="noreferrer"
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={`View ${name}`}
              onClick={(event) => {
                event.preventDefault();
                setViewing(true);
              }}
            >
              <EyeIcon width={14} height={14} />
            </ActionIcon>
          </Tooltip>
        )}

        <FileButton onChange={(picked) => picked && onFileChange(fileNamedAfter(picked, name))} accept={ACCEPT}>
          {(props) => (
            <Tooltip label={file ? 'Replace file' : 'Upload file'}>
              <ActionIcon {...props} variant="subtle" color="gray" size="sm" aria-label={file ? `Replace ${name}` : `Upload ${name}`}>
                <PaperclipIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          )}
        </FileButton>

        <Tooltip label="Delete document">
          <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Delete ${name}`} onClick={onRemove}>
            <TrashIcon width={14} height={14} />
          </ActionIcon>
        </Tooltip>
      </Group>

      <DocumentViewerModal file={file} title={name} opened={viewing} onClose={() => setViewing(false)} />
    </Group>
  );
}
