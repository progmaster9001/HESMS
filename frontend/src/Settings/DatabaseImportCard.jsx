import { useState } from 'react';
import { Alert, Button, Code, FileInput, Group, Loader, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { importAttendanceDatabase } from '../hooks/useAttendance';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import classes from './BiometricSettings.module.css';
import { STATUS_COLORS } from '../theme/status';

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 'es'}`;

/**
 * Settings › Biometric devices › Import from the attendance database: for when a device's own logs
 * were cleared. ZKTeco's desktop attendance software (ZKTime 5.0, ZKAccess…) keeps every punch it
 * ever downloaded in its database — att2000.mdb or att.accdb in its folder on the computer it runs
 * on. The punches of the chosen days are taken in like Download data's: ones already here are
 * skipped, and the attendance for those days updates. The file is only read, never changed.
 */
export default function DatabaseImportCard({ canEdit }) {
  const today = new Date();
  const [file, setFile] = useState(null);
  const [from, setFrom] = useState(dateKey(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(dateKey(today));
  const [password, setPassword] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [result, setResult] = useState(null);
  const run = useAsyncAction();
  const fieldErrors = getFieldErrors(run.error);

  const submit = async (event) => {
    event.preventDefault();
    setResult(null);
    setDialogOpen(true);
    await run.run(async () => setResult(await importAttendanceDatabase(file, { from, to, password })));
  };
  const closeDialog = () => {
    setDialogOpen(false);
    // A wrong password or file is fixed in the card itself; its error stays shown there.
    if (!run.error) run.reset();
  };

  return (
    <section className={classes.section}>
      <div className={layout.cardHead}>
        <div className={layout.cardTitle}>
          <Text fw={700}>Import from the attendance database</Text>
          <Text size="xs" c="dimmed">
            When a device&apos;s logs were cleared
          </Text>
        </div>
      </div>
      <Text size="sm">
        ZKTeco&apos;s attendance software keeps every punch it downloaded in its database: <Code>att2000.mdb</Code> or{' '}
        <Code>att.accdb</Code>, in its folder on the computer it runs on. Choose the file and the days to take in. Punches
        already here are skipped; the file isn&apos;t changed.
      </Text>
      <form onSubmit={submit} noValidate>
        <Stack gap="sm">
          <FileInput
            label="Database file"
            placeholder="att2000.mdb or att.accdb"
            accept=".mdb,.accdb"
            variant="filled"
            clearable
            value={file}
            onChange={(next) => {
              setFile(next);
              run.reset();
            }}
            error={fieldErrors.file}
            disabled={!canEdit}
          />
          <div className={classes.importFields}>
            <TextInput label="From" type="date" variant="filled" value={from} error={fieldErrors.from} onChange={(e) => setFrom(e.currentTarget.value)} disabled={!canEdit} />
            <TextInput label="To" type="date" variant="filled" value={to} error={fieldErrors.to} onChange={(e) => setTo(e.currentTarget.value)} disabled={!canEdit} />
            <PasswordInput
              label="Password"
              description="Only if it has one"
              variant="filled"
              value={password}
              error={fieldErrors.password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              disabled={!canEdit}
              autoComplete="off"
            />
          </div>
          {run.error && !dialogOpen && Object.keys(fieldErrors).length === 0 && (
            <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
              {getErrorMessage(run.error)}
            </Alert>
          )}
          {canEdit && (
            <Group justify="flex-end">
              <Button type="submit" disabled={!file}>
                Import punches
              </Button>
            </Group>
          )}
        </Stack>
      </form>

      <Modal
        opened={dialogOpen}
        onClose={run.pending ? () => {} : closeDialog}
        title={<Text fw={600}>Import from {file?.name ?? 'the database'}</Text>}
        centered
        radius="lg"
        withCloseButton={!run.pending}
        closeOnClickOutside={!run.pending}
        closeOnEscape={!run.pending}
      >
        <Stack gap="sm">
          {run.pending && (
            <Group gap="sm" wrap="nowrap" py="xs">
              <Loader size="sm" />
              <Text size="sm">Reading the punches… a large database can take a minute.</Text>
            </Group>
          )}
          {run.error && (
            <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
              {getErrorMessage(run.error)}
            </Alert>
          )}
          {result && (
            <>
              <Alert color={result.found ? STATUS_COLORS.success : STATUS_COLORS.info} variant="light" radius="md">
                {result.found
                  ? `Done: ${plural(result.added, 'punch')} added. The attendance for those days is up to date.`
                  : 'The database has no punches on those days.'}
              </Alert>
              {result.found > 0 && (
                <div className={classes.importResult}>
                  {[
                    ['In the date range', plural(result.found, 'punch')],
                    ['Added', plural(result.added, 'punch')],
                    ['Already here', plural(result.alreadyHad, 'punch')],
                    ['People', result.people.toLocaleString()],
                  ].map(([label, value]) => (
                    <div key={label} className={classes.importNumber}>
                      <Text size="xs" c="dimmed">
                        {label}
                      </Text>
                      <Text fw={700}>{value}</Text>
                    </div>
                  ))}
                </div>
              )}
              {result.unmatched > 0 && (
                <Text size="xs" c="dimmed">
                  {plural(result.unmatched, 'punch')} from User IDs no employee has: they wait under Unmatched punches.
                </Text>
              )}
            </>
          )}
          {!run.pending && (
            <Group justify="flex-end">
              <Button onClick={closeDialog}>Close</Button>
            </Group>
          )}
        </Stack>
      </Modal>
    </section>
  );
}
