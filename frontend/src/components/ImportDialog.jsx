import { useState } from 'react';
import { Alert, Badge, Button, Checkbox, FileButton, Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import Modal from './Modal';
import { checkImport, downloadImportTemplate, runImport } from '../api/imports';
import useAsyncAction from '../hooks/useAsyncAction';
import { DownloadIcon, UploadIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './ImportDialog.module.css';
import { STATUS_COLORS } from '../theme/status';

const STATUS = {
  ready: { label: 'Ready', color: 'teal' },
  imported: { label: 'Imported', color: 'teal' },
  update: { label: 'Will update', color: 'blue' },
  updated: { label: 'Updated', color: 'blue' },
  kept: { label: 'Not updated', color: 'gray' },
  exists: { label: 'Already there', color: 'gray' },
  error: { label: 'Problem', color: 'red' },
};

/** Which rows each filter shows, by status. */
const SHOWN = {
  all: () => true,
  ready: (status) => status === 'ready' || status === 'imported',
  updates: (status) => status === 'update' || status === 'updated' || status === 'kept',
  exists: (status) => status === 'exists',
  problems: (status) => status === 'error',
};

/**
 * Import from Excel (api/imports.js): download the template, choose a filled-in file, see every
 * row checked (nothing saved yet), then import the ready ones. A row for an employee already there
 * with something different is an update, listing what changes - ticked, so it's made, unless
 * unticked. Rows with nothing different are skipped and rows with problems are left out, each with
 * why; fix the file and import it again for those.
 *
 *   <ImportDialog opened={…} onClose={…} onImported={reload} kind="employees" noun={['employee', 'employees']}
 *     columns={[{ heading: 'ID No.', required: true }, …]} detailLabel="Department" showId />
 */
export default function ImportDialog({ opened, onClose, onImported, kind, noun, columns, detailLabel, showId = false }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null); // { rows, counts } from the check, then from the import
  const [done, setDone] = useState(false);
  const [show, setShow] = useState('all');
  const [excluded, setExcluded] = useState(() => new Set()); // sheet rows of unticked updates
  const check = useAsyncAction();
  const save = useAsyncAction();
  const template = useAsyncAction();
  const fullScreen = useMediaQuery('(max-width: 48em)');
  const [singular, plural] = noun;

  const reset = () => {
    setFile(null);
    setResult(null);
    setDone(false);
    setShow('all');
    setExcluded(new Set());
    check.reset();
    save.reset();
  };
  const close = () => {
    reset();
    onClose();
  };

  const choose = (picked) => {
    if (!picked) return;
    reset();
    setFile(picked);
    check.run(async () => setResult(await checkImport(kind, picked)));
  };
  const importReady = () =>
    save.run(async () => {
      const imported = await runImport(kind, file, [...excluded]);
      setResult(imported);
      setDone(true);
      setShow('all');
      // This tab made the change, so the live update skips it: the page reloads its list itself.
      if (imported.counts.imported > 0 || imported.counts.updated > 0) await onImported?.();
    });

  const counts = result?.counts;
  const ready = counts?.ready ?? 0;
  const problems = counts?.error ?? 0;
  const rows = result?.rows ?? [];
  const updates = rows.filter((row) => row.status === 'update');
  const hasUpdates = (counts?.update ?? 0) + (counts?.updated ?? 0) + (counts?.kept ?? 0) > 0;
  const ticked = updates.filter((row) => !excluded.has(row.row)).length;
  const shown = rows.filter((row) => SHOWN[show](row.status));
  const tickable = hasUpdates && !done; // the tick column
  const columnCount = (showId ? 5 : 4) + (tickable ? 1 : 0);

  const tick = (row, on) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (on) next.delete(row);
      else next.add(row);
      return next;
    });
  const leftOut = (row) => row.status === 'update' && excluded.has(row.row);
  const tickAll = (on) => setExcluded(on ? new Set() : new Set(updates.map((row) => row.row)));

  const plainImport = `Import ${ready > 0 ? ready : ''} ${ready === 1 ? singular : plural}`;
  const importLabel =
    hasUpdates && ticked > 0
      ? ready > 0
        ? `Add ${ready}, update ${ticked}`
        : `Update ${ticked} ${ticked === 1 ? singular : plural}`
      : plainImport;

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={
        <Text component="span" fw={600} size="lg">
          Import {plural}
        </Text>
      }
      size="xl"
      radius="lg"
      centered
      fullScreen={fullScreen}
      overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
    >
      <div className={classes.body}>
        <div className={classes.format}>
          <Text size="sm" fw={600}>
            Excel columns (first row)
          </Text>
          <div className={classes.columns}>
            {columns.map((column) => (
              <Badge key={column.heading} variant={column.required ? 'filled' : 'light'} color={column.required ? 'teal' : 'gray'} radius="sm" tt="none">
                {column.heading}
              </Badge>
            ))}
          </div>
          <Text size="xs" c="dimmed">
            Filled: required. The template&apos;s second sheet explains each column.
          </Text>
        </div>

        <Group gap="xs">
          <Button
            variant="default"
            leftSection={<DownloadIcon width={14} height={14} />}
            loading={template.pending}
            onClick={() => template.run(() => downloadImportTemplate(kind))}
          >
            Download template
          </Button>
          <FileButton onChange={choose} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
            {(props) => (
              <Button {...props} variant={result ? 'default' : 'filled'} leftSection={<UploadIcon width={14} height={14} />} loading={check.pending}>
                {file ? 'Choose another file' : 'Choose Excel file'}
              </Button>
            )}
          </FileButton>
          {file && (
            <Text size="sm" c="dimmed" className={classes.fileName}>
              {file.name}
            </Text>
          )}
        </Group>

        {(template.error || check.error || save.error) && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {getErrorMessage(template.error || check.error || save.error)}
          </Alert>
        )}

        {done && (
          <Alert color={STATUS_COLORS.success} variant="light" radius="md" role="status">
            {counts.imported} {counts.imported === 1 ? singular : plural} imported
            {counts.updated > 0 && `, ${counts.updated} updated`}.
            {problems > 0 && ` ${problems} left out - fix them in the file and import it again.`}
          </Alert>
        )}

        {result && (
          <>
            <Group justify="space-between" gap="xs">
              <Group gap={6}>
                <Badge color="teal" variant="light" radius="sm" tt="none">
                  {done ? `${counts.imported} imported` : `${ready} ready`}
                </Badge>
                {(done ? counts.updated : counts.update) > 0 && (
                  <Badge color="blue" variant="light" radius="sm" tt="none">
                    {done ? `${counts.updated} updated` : `${ticked} of ${counts.update} to update`}
                  </Badge>
                )}
                {done && counts.kept > 0 && (
                  <Badge color="gray" variant="light" radius="sm" tt="none">
                    {counts.kept} not updated
                  </Badge>
                )}
                {counts.exists > 0 && (
                  <Badge color="gray" variant="light" radius="sm" tt="none">
                    {counts.exists} already there
                  </Badge>
                )}
                {problems > 0 && (
                  <Badge color="red" variant="light" radius="sm" tt="none">
                    {problems} with problems
                  </Badge>
                )}
              </Group>
              <SegmentedControl
                size="xs"
                value={show}
                onChange={setShow}
                data={[
                  { value: 'all', label: `All · ${counts.total}` },
                  { value: 'ready', label: done ? 'Imported' : 'Ready' },
                  ...(hasUpdates ? [{ value: 'updates', label: done ? 'Updated' : 'Updates' }] : []),
                  { value: 'exists', label: 'Already there' },
                  { value: 'problems', label: 'Problems' },
                ]}
              />
            </Group>

            <div className={classes.tableScroll}>
              <Table className={classes.table} withRowBorders={false} stickyHeader>
                <Table.Thead>
                  <Table.Tr>
                    {tickable && (
                      <Table.Th className={classes.tick}>
                        <Checkbox
                          size="xs"
                          aria-label="Make every update"
                          checked={updates.length > 0 && ticked === updates.length}
                          indeterminate={ticked > 0 && ticked < updates.length}
                          disabled={updates.length === 0}
                          onChange={(event) => tickAll(event.currentTarget.checked)}
                        />
                      </Table.Th>
                    )}
                    <Table.Th>Row</Table.Th>
                    {showId && <Table.Th>ID</Table.Th>}
                    <Table.Th>Name</Table.Th>
                    <Table.Th>{detailLabel}</Table.Th>
                    <Table.Th>Status</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {shown.length === 0 ? (
                    <Table.Tr>
                      <Table.Td colSpan={columnCount}>
                        <Text size="sm" c="dimmed">
                          No rows here.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ) : (
                    shown.map((row) => (
                      <Table.Tr key={row.row} data-status={row.status} data-excluded={excluded.has(row.row) || undefined}>
                        {tickable && (
                          <Table.Td className={classes.tick}>
                            {row.status === 'update' && (
                              <Checkbox
                                size="xs"
                                aria-label={`Update row ${row.row}`}
                                checked={!excluded.has(row.row)}
                                onChange={(event) => tick(row.row, event.currentTarget.checked)}
                              />
                            )}
                          </Table.Td>
                        )}
                        <Table.Td className={classes.rowNumber}>{row.row}</Table.Td>
                        {showId && <Table.Td>{row.id || '—'}</Table.Td>}
                        <Table.Td className={classes.name}>{row.name || '—'}</Table.Td>
                        <Table.Td>{row.detail || '—'}</Table.Td>
                        <Table.Td>
                          <Badge size="sm" variant="light" color={leftOut(row) ? 'gray' : STATUS[row.status].color} radius="sm" tt="none">
                            {leftOut(row) ? 'Won’t update' : STATUS[row.status].label}
                            {row.status === 'imported' && !showId && row.id ? ` · ${row.id}` : ''}
                          </Badge>
                          {row.changes?.length > 0 && (
                            <ul className={classes.changes}>
                              {row.changes.map((change) => (
                                <li key={change}>{change}</li>
                              ))}
                            </ul>
                          )}
                          {row.messages.length > 0 && (
                            <ul className={classes.messages} data-status={row.status}>
                              {row.messages.map((message) => (
                                <li key={message}>{message}</li>
                              ))}
                            </ul>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    ))
                  )}
                </Table.Tbody>
              </Table>
            </div>
          </>
        )}

        <div className={classes.footer}>
          <Button variant="default" onClick={close}>
            {done ? 'Done' : 'Cancel'}
          </Button>
          {!done && (
            <Button onClick={importReady} disabled={!result || ready + ticked === 0 || check.pending} loading={save.pending}>
              {importLabel}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
