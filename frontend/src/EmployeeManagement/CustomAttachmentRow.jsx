import { ActionIcon, FileButton, Group, Text, TextInput, Tooltip } from '@mantine/core';
import { EyeIcon, PaperclipIcon, TrashIcon } from '../ShiftCodeManager/Icons';
import { useObjectUrl } from './useObjectUrl';

const ACCEPT = 'image/*,.pdf';

/**
 * One freeform "additional document" row: a name the user types themselves
 * (there's no fixed checklist for these) plus a file. Used for anything
 * outside the standard compliance list — see AttachmentField for that one.
 */
export default function CustomAttachmentRow({ label, file, onLabelChange, onFileChange, onRemove }) {
  const url = useObjectUrl(file);

  return (
    <Group align="center" wrap="nowrap" gap="sm">
      <TextInput
        placeholder="e.g. NBI Clearance"
        variant="filled"
        size="sm"
        value={label}
        onChange={(e) => onLabelChange(e.currentTarget.value)}
        style={{ flex: 1 }}
      />

      {file && (
        <Text size="xs" c="dimmed" truncate maw={140} title={file.name}>
          {file.name}
        </Text>
      )}

      <Group gap={4} wrap="nowrap">
        {file && (
          <Tooltip label="View">
            <ActionIcon component="a" href={url} target="_blank" rel="noreferrer" variant="subtle" color="gray" size="sm">
              <EyeIcon width={14} height={14} />
            </ActionIcon>
          </Tooltip>
        )}

        <FileButton onChange={onFileChange} accept={ACCEPT}>
          {(props) => (
            <Tooltip label={file ? 'Replace' : 'Upload'}>
              <ActionIcon {...props} variant="subtle" color="gray" size="sm" aria-label={file ? 'Replace file' : 'Upload file'}>
                <PaperclipIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          )}
        </FileButton>

        <Tooltip label="Remove document">
          <ActionIcon variant="subtle" color="red" size="sm" aria-label="Remove document" onClick={onRemove}>
            <TrashIcon width={14} height={14} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}
