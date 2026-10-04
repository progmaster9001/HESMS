import { useState } from 'react';
import { Alert, Badge, Button, Code, Group, Paper, Stack, Switch, Text, TextInput } from '@mantine/core';
import DataState from '../components/DataState';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { fetchFromDevice, removeAttendanceDevice, setDeviceAllowed, useAttendanceDevices } from '../hooks/useAttendance';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import classes from './EmployeeManagement.module.css';

/** "just now", "5 min ago", "3 h ago", or the date. */
function lastContact(value) {
  if (!value) return 'never';
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`;
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shortDay = (value) => new Date(value.replace(' ', 'T')).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const shortTime = (value) =>
  new Date(value.replace(' ', 'T')).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * The device's latest request to send its punches again — a Fetch from device, or the catch-up it
 * gets when it reconnects — in words: "Fetch Oct 1–4: sent to the device 2 min ago".
 */
function requestStatus(device) {
  const latest = [...(device.commands ?? [])].reverse().find((c) => c.kind === 'fetch' || c.kind === 'catchUp');
  if (!latest) return null;
  const what = latest.kind === 'fetch' ? `Fetch ${shortDay(latest.from)}–${shortDay(latest.to)}` : `Catch-up since ${shortTime(latest.from)}`;
  if (latest.status === 'queued') return { text: `${what}: waiting for the device to check in`, color: 'orange' };
  if (latest.status === 'sent') return { text: `${what}: sent to the device ${lastContact(latest.sentAt)}`, color: 'blue' };
  if (latest.status === 'failed') return { text: `${what}: the device couldn't (code ${latest.returnCode})`, color: 'red' };
  return { text: `${what}: done ${lastContact(latest.doneAt)}`, color: 'teal' };
}

/**
 * The fingerprint devices that send punches (ZKTeco ADMS "push"), on Configuration: how to point a
 * device at this computer, and which devices' punches are accepted. A device shows up here on its
 * first contact; nothing it sends is stored until it's switched on.
 */
export default function AttendanceDevicesPanel({ canEdit }) {
  const devices = useAttendanceDevices();
  return (
    <Paper withBorder radius="md" p="md" maw={460} className={classes.configPanel}>
      <Stack gap={4}>
        <Text size="sm" fw={600}>
          Attendance devices
        </Text>
        <DataState state={devices} loadingLabel="Loading devices…" errorTitle="Unable to load attendance devices.">
          {() => <DeviceList data={devices.data} canEdit={canEdit} />}
        </DataState>
      </Stack>
    </Paper>
  );
}

function DeviceList({ data, canEdit }) {
  const { devices, server } = data;
  const toggle = useAsyncAction();
  const [removing, setRemoving] = useState(null);
  const remove = useAsyncAction();
  const [fetching, setFetching] = useState(null); // the device whose Fetch dialog is open
  const addresses = server.addresses.length ? server.addresses : ["this computer's IP address"];

  return (
    <>
      <Text size="xs" c="dimmed">
        Fingerprint devices send each clock-in and clock-out here. On the device, open{' '}
        <b>Comm. › Cloud Server Setting</b> (ADMS) and set the server address to{' '}
        {addresses.map((address, i) => (
          <span key={address}>
            {i > 0 && ' or '}
            <Code>{address}</Code>
          </span>
        ))}
        , port <Code>{server.port ?? 5000}</Code>, HTTPS off. It appears below once it connects; switch it on to accept
        its punches. The device&apos;s User ID must be the employee&apos;s ID number (for E-002, User ID 2).
      </Text>

      {devices.length === 0 ? (
        <Text size="sm" c="dimmed" py="sm">
          No device has connected yet.
        </Text>
      ) : (
        <div className={classes.deviceList}>
          {devices.map((device) => (
            <div key={device.id} className={classes.deviceRow}>
              <div className={classes.deviceInfo}>
                <Group gap={6} wrap="nowrap">
                  <Text size="sm" fw={600} ff="monospace" truncate>
                    {device.serialNumber}
                  </Text>
                  <Badge size="xs" variant="light" color={device.allowed ? 'teal' : 'orange'}>
                    {device.allowed ? 'Accepting' : 'Waiting'}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed" truncate>
                  Last contact {lastContact(device.lastSeenAt)}
                  {device.lastAddress && ` · ${device.lastAddress}`}
                </Text>
                {requestStatus(device) && (
                  <Text size="xs" c={requestStatus(device).color}>
                    {requestStatus(device).text}
                  </Text>
                )}
                {canEdit && device.allowed && (
                  <Button variant="subtle" size="compact-xs" px={0} mt={2} onClick={() => setFetching(device)}>
                    Fetch from device…
                  </Button>
                )}
              </div>
              <Switch
                aria-label={`Accept punches from ${device.serialNumber}`}
                checked={device.allowed}
                disabled={!canEdit || toggle.pending}
                onChange={(e) => toggle.run(() => setDeviceAllowed(device.id, e.currentTarget.checked))}
              />
              {canEdit && (
                <Button variant="subtle" color="red" size="compact-xs" onClick={() => setRemoving(device)}>
                  Remove
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {toggle.error && (
        <Alert color="red" variant="light" radius="md" role="alert">
          {getErrorMessage(toggle.error)}
        </Alert>
      )}

      <Modal
        opened={Boolean(fetching)}
        onClose={() => setFetching(null)}
        title={<Text fw={600}>Fetch from {fetching?.serialNumber}</Text>}
        centered
        radius="lg"
      >
        {fetching && <FetchForm device={fetching} onClose={() => setFetching(null)} />}
      </Modal>

      <Modal
        opened={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={<Text fw={600}>Remove device?</Text>}
        centered
        radius="lg"
      >
        <Stack gap="sm">
          <Text size="sm">
            <b>{removing?.serialNumber}</b> is taken off this list; the punches it already sent are kept. If it contacts
            the app again it reappears, waiting to be switched on.
          </Text>
          {remove.error && (
            <Alert color="red" variant="light" radius="md" role="alert">
              {getErrorMessage(remove.error)}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              color="red"
              loading={remove.pending}
              onClick={async () => {
                if (!(await remove.run(() => removeAttendanceDevice(removing.id)))) setRemoving(null);
              }}
            >
              Remove
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

/**
 * Asks the device to send its punches between two days again — e.g. after deleting an employee took
 * theirs, or to fill a gap. Ones already here are skipped; ones whose employee is gone come back as
 * unmatched punches. Defaults to this month so far.
 */
function FetchForm({ device, onClose }) {
  const today = new Date();
  const [from, setFrom] = useState(dateKey(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(dateKey(today));
  const send = useAsyncAction();
  const fieldErrors = getFieldErrors(send.error);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!(await send.run(() => fetchFromDevice(device.id, { from, to })))) onClose();
      }}
      noValidate
    >
      <Stack gap="sm">
        <Text size="sm">
          The device is asked to send its punches for these days again when it next checks in (every few seconds while
          it&apos;s on). Punches already here are skipped. It can only send what it still has in its memory.
        </Text>
        <Group grow gap="sm">
          <TextInput label="From" type="date" variant="filled" value={from} error={fieldErrors.from} onChange={(e) => setFrom(e.currentTarget.value)} />
          <TextInput label="To" type="date" variant="filled" value={to} error={fieldErrors.to} onChange={(e) => setTo(e.currentTarget.value)} />
        </Group>
        {send.error && !fieldErrors.from && !fieldErrors.to && (
          <Alert color="red" variant="light" radius="md" role="alert">
            {fieldErrors.allowed ?? getErrorMessage(send.error)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={send.pending}>
            Fetch
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
