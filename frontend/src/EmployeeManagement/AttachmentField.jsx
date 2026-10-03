import { useState } from 'react';
import { ActionIcon, Button, FileButton, Group, Text, Tooltip } from '@mantine/core';
import { CheckCircleIcon, CircleIcon, EyeIcon, PaperclipIcon, TrashIcon } from '../ShiftCodeManager/Icons';
import DocumentViewerModal from './DocumentViewerModal';
import { formatFileSize } from './employeeUtils';
import { useObjectUrl } from './useObjectUrl';
import classes from './AttachmentField.module.css';

const ACCEPT = 'image/*,.pdf';

/**
 * One optional file slot — a leading check (filled once attached, hollow
 * otherwise) so completion reads at a glance, a label, and either Upload or
 * the attached file's name with View / Replace / Remove. `value` is a File
 * or null; the file itself (and its preview URL) only lives in memory for
 * this session, same as the rest of the app's data.
 */
export default function AttachmentField({ label, value, onChange }) {
  const url = useObjectUrl(value);
  const [viewing, setViewing] = useState(false);

  return (
    <div className={`${classes.row} ${value ? classes.complete : ''}`}>
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
          {value ? (
            <CheckCircleIcon width={16} height={16} className={classes.checkIcon} />
          ) : (
            <CircleIcon width={16} height={16} className={classes.circleIcon} />
          )}
          <div style={{ minWidth: 0 }}>
            <Text size="sm" className={classes.label}>
              {label}
            </Text>
            {value && (
              <Text size="xs" c="dimmed" truncate title={value.name}>
                {value.name} · {formatFileSize(value.size)}
              </Text>
            )}
          </div>
        </Group>

        <Group gap={4} wrap="nowrap">
          {value && (
            <Tooltip label="View">
              {/* A link that opens the in-app viewer: unlike a button it still works while the form
                  is disabled (a resigned employee), and middle-click still opens a tab. */}
              <ActionIcon
                component="a"
                href={url}
                target="_blank"
                rel="noreferrer"
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={`View ${label}`}
                onClick={(event) => {
                  event.preventDefault();
                  setViewing(true);
                }}
              >
                <EyeIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          )}

          <FileButton onChange={onChange} accept={ACCEPT}>
            {(props) =>
              value ? (
                <Tooltip label="Replace">
                  <ActionIcon {...props} variant="subtle" color="gray" size="sm" aria-label={`Replace ${label}`}>
                    <PaperclipIcon width={14} height={14} />
                  </ActionIcon>
                </Tooltip>
              ) : (
                <Button {...props} variant="default" size="compact-xs" leftSection={<PaperclipIcon width={13} height={13} />}>
                  Upload
                </Button>
              )
            }
          </FileButton>

          {value && (
            <Tooltip label="Remove">
              <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Remove ${label}`} onClick={() => onChange(null)}>
                <TrashIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      <DocumentViewerModal file={value} title={label} opened={viewing} onClose={() => setViewing(false)} />
    </div>
  );
}
