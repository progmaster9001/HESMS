import { useState } from 'react';
import { Alert, Badge, Button, FileButton, Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import Modal from './Modal';
import { checkImport, downloadImportTemplate, runImport } from '../api/imports';
import useAsyncAction from '../hooks/useAsyncAction';
import { DownloadIcon, UploadIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './ImportDialog.module.css';

const STATUS = {
  ready: { label: 'Ready', color: 'teal' },
  imported: { label: 'Imported', color: 'teal' },
  exists: { label: 'Already there', color: 'gray' },
  error: { label: 'Problem', color: 'red' },
};

/**
 * Import from Excel (api/imports.js): download the template, choose a filled-in file, see every
 * row checked (nothing saved yet), then import the ready ones. Rows already there are skipped and
 * rows with problems are left out, each with why; fix the file and import it again for those.
 *
 *   <ImportDialog opened={…} onClose={…} onImported={reload} kind="employees" noun={['employee', 'employees']}
 *     columns={[{ heading: 'ID No.', required: true }, …]} detailLabel="Department" showId />
 */
export default function ImportDialog({ opened, onClose, onImported, kind, noun, columns, detailLabel, showId = false }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null); // { rows, counts } from the check, then from the import
  const [done, setDone] = useState(false);
  const [show, setShow] = useState('all');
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
      const imported = await runImport(kind, file);
      setResult(imported);
      setDone(true);
      setShow('all');
      // This tab made the change, so the live update skips it: the page reloads its list itself.
      if (imported.counts.imported > 0) await onImported?.();
    });

  const counts = result?.counts;
  const ready = counts?.ready ?? 0;
  const problems = counts?.error ?? 0;
  const shown = (result?.rows ?? []).filter((row) =>
    show === 'all' ? true : show === 'problems' ? row.status === 'error' : show === 'exists' ? row.status === 'exists' : row.status === 'ready' || row.status === 'imported'
  );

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
          <Alert color="red" variant="light" radius="md" role="alert">
            {getErrorMessage(template.error || check.error || save.error)}
          </Alert>
        )}

        {done && (
          <Alert color="teal" variant="light" radius="md" role="status">
            {counts.imported} {counts.imported === 1 ? singular : plural} imported.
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
                  { value: 'exists', label: 'Already there' },
                  { value: 'problems', label: 'Problems' },
                ]}
              />
            </Group>

            <div className={classes.tableScroll}>
              <Table className={classes.table} withRowBorders={false} stickyHeader>
                <Table.Thead>
                  <Table.Tr>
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
                      <Table.Td colSpan={showId ? 5 : 4}>
                        <Text size="sm" c="dimmed">
                          No rows here.
                        </Text>
                      </Table.Td>
                    </Table.Tr>
                  ) : (
                    shown.map((row) => (
                      <Table.Tr key={row.row} data-status={row.status}>
                        <Table.Td className={classes.rowNumber}>{row.row}</Table.Td>
                        {showId && <Table.Td>{row.id || '—'}</Table.Td>}
                        <Table.Td className={classes.name}>{row.name || '—'}</Table.Td>
                        <Table.Td>{row.detail || '—'}</Table.Td>
                        <Table.Td>
                          <Badge size="sm" variant="light" color={STATUS[row.status].color} radius="sm" tt="none">
                            {STATUS[row.status].label}
                            {row.status === 'imported' && !showId && row.id ? ` · ${row.id}` : ''}
                          </Badge>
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
            <Button onClick={importReady} disabled={!result || ready === 0 || check.pending} loading={save.pending}>
              Import {ready > 0 ? ready : ''} {ready === 1 ? singular : plural}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
