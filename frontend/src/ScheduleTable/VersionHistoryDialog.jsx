import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Group, Loader, ScrollArea, Stack, Text, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import { getScheduleVersion, getScheduleVersions } from '../api/schedules';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './VersionHistoryDialog.module.css';
import { STATUS_COLORS } from '../theme/status';

const when = (iso) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * A schedule's version history (kept by the server on every save): newest first, each with when,
 * who and what changed. Preview shows that version's printout (`renderPreview(snapshot)`); Restore
 * puts its employees and shifts back on the page as unsaved changes (`onRestore(snapshot)`) — Save
 * keeps them, Undo takes them back. Not in a locked month (`locked`).
 *
 *   <VersionHistoryDialog opened={…} onClose={…} scheduleId={id} locked={…} onRestore={…} renderPreview={…} />
 */
export default function VersionHistoryDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Version history</Text>} size="min(1100px, 96vw)" radius="lg" centered>
      {/* Mounted only while open, so each opening loads the history afresh. */}
      {opened && <History {...props} onClose={onClose} />}
    </Modal>
  );
}

function History({ scheduleId, locked, onRestore, renderPreview, onClose }) {
  const [versions, setVersions] = useState(null);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(null); // { id, snapshot } | { id, loading: true }
  const [restoring, setRestoring] = useState(null);

  useEffect(() => {
    let live = true;
    getScheduleVersions(scheduleId)
      .then((list) => live && setVersions(list))
      .catch((failure) => live && setError(getErrorMessage(failure)));
    return () => {
      live = false;
    };
  }, [scheduleId]);

  const preview = async (version) => {
    if (previewing?.id === version.id) {
      setPreviewing(null);
      return;
    }
    setPreviewing({ id: version.id, loading: true });
    try {
      const full = await getScheduleVersion(scheduleId, version.id);
      setPreviewing((current) => (current?.id === version.id ? { id: version.id, snapshot: full.snapshot } : current));
    } catch (failure) {
      setPreviewing(null);
      setError(getErrorMessage(failure));
    }
  };

  const restore = async (version) => {
    setRestoring(version.id);
    try {
      const full = await getScheduleVersion(scheduleId, version.id);
      onRestore(full.snapshot);
      onClose();
    } catch (failure) {
      setError(getErrorMessage(failure));
      setRestoring(null);
    }
  };

  if (error) {
    return (
      <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
        {error}
      </Alert>
    );
  }
  if (!versions) {
    return (
      <Group justify="center" p="lg">
        <Loader size="sm" />
      </Group>
    );
  }

  if (versions.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No versions kept yet: the history starts with this schedule&apos;s next save.
      </Text>
    );
  }

  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        Restore puts a version&apos;s employees and shifts back on the page, unsaved: Save keeps them, Undo takes them back.
      </Text>
      <ScrollArea.Autosize mah="min(70vh, 720px)" type="auto" offsetScrollbars>
        <Stack gap={0} className={classes.list}>
          {versions.map((version, index) => (
            <div key={version.id} className={classes.version}>
              <div className={classes.row}>
                <div className={classes.info}>
                  <Group gap={8} wrap="nowrap">
                    <Text fw={700} size="sm">
                      Version {version.number}
                    </Text>
                    {index === 0 && (
                      <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                        Current
                      </Badge>
                    )}
                  </Group>
                  <Text size="xs" c="dimmed">
                    {when(version.at)}
                    {version.by.name ? ` · ${version.by.name}` : ''}
                  </Text>
                  <Text size="xs" className={classes.changes}>
                    {version.action === 'created'
                      ? 'Created'
                      : version.changes.length > 0
                        ? version.changes.join(' · ')
                        : 'Saved (the history starts here)'}
                  </Text>
                </div>
                <Group gap="xs" wrap="nowrap">
                  <Button size="xs" variant="default" onClick={() => preview(version)}>
                    {previewing?.id === version.id ? 'Hide' : 'Preview'}
                  </Button>
                  {index > 0 && (
                    <Tooltip label="This month is locked" disabled={!locked} withArrow>
                      <span>
                        <Button size="xs" variant="light" disabled={locked} loading={restoring === version.id} onClick={() => restore(version)}>
                          Restore
                        </Button>
                      </span>
                    </Tooltip>
                  )}
                </Group>
              </div>
              {previewing?.id === version.id && (
                <div className={classes.preview}>
                  {previewing.loading ? (
                    <Group justify="center" p="md">
                      <Loader size="sm" />
                    </Group>
                  ) : (
                    renderPreview(previewing.snapshot, version)
                  )}
                </div>
              )}
            </div>
          ))}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  );
}
