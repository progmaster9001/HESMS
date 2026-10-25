import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Code, Group, Loader, Stack, Text, TextInput } from '@mantine/core';
import DataState from '../components/DataState';
import Modal from '../components/Modal';
import { notify } from '../components/notify';
import useAsyncAction from '../hooks/useAsyncAction';
import {
  fetchFromDevice,
  removeAttendanceDevice,
  renameAttendanceDevice,
  setDeviceAllowed,
  useAttendanceDevices,
  useDevicesPolling,
} from '../hooks/useAttendance';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import { StatStrip } from '../EmployeeManagement/ManagerParts';
import classes from './BiometricSettings.module.css';
import { STATUS_COLORS } from '../theme/status';

/** A device not in touch for this long has no signal (they check in every ~10 s). Matches the API's ONLINE_MS. */
const ONLINE_MS = 2 * 60_000;
/** How long the Connect dialog waits for the first check-in before saying something's wrong. */
const CONNECT_PATIENCE_MS = 45_000;
/** How long Download data waits for the device to answer before saying it hasn't. */
const DOWNLOAD_PATIENCE_MS = 60_000;
/** A download is finished once the device has answered and nothing more has arrived for this long. */
const DOWNLOAD_QUIET_MS = 5_000;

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
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 'es'}`;

/** What a device is called: its name here, else the one it gives itself, else its serial number (the API's deviceLabel). */
const labelOf = (device) => device.name || device.reportedName || device.serialNumber;

/** Connected (switched on) and checked in since — the API's isConfirmed. */
const isConfirmed = (d) => Boolean(d.allowed && d.connectedAt && d.lastSeenAt && new Date(d.lastSeenAt) >= new Date(d.connectedAt));

/** Where a device stands, for its badge — and whether Download data is possible ('connected'). */
function deviceState(device, now) {
  if (!device.allowed) return { key: 'disconnected', label: 'Disconnected', color: 'gray' };
  if (!isConfirmed(device)) return { key: 'connecting', label: 'Connecting…', color: 'orange' };
  if (now - new Date(device.lastSeenAt).getTime() > ONLINE_MS) return { key: 'noSignal', label: 'No signal', color: 'red' };
  return { key: 'connected', label: 'Connected', color: 'teal' };
}

/** The device's latest Download data, in words: "Download Oct 1–4: 42 punches, 5 new". */
function downloadStatus(device) {
  const latest = [...(device.commands ?? [])].reverse().find((c) => c.kind === 'fetch');
  if (!latest) return null;
  const what = `Download ${shortDay(latest.from)}–${shortDay(latest.to)}`;
  if (latest.status === 'queued') return { text: `${what}: waiting for the device`, color: 'orange' };
  if (latest.status === 'failed' && !latest.received) return { text: `${what}: the device couldn't (code ${latest.returnCode})`, color: 'red' };
  return { text: `${what}: ${plural(latest.received ?? 0, 'punch')}, ${latest.added ?? 0} new`, color: 'dimmed' };
}

/** Re-renders every `ms`, for time-based states (no signal, a dialog's patience). */
function useNow(ms) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/**
 * Settings › Biometric devices: the devices that send punches — fingerprint or face (ZKTeco ADMS
 * "push"). The numbers across the top, how to point a device at this computer next to `aside` (the
 * attendance-database import), then a card per device: connecting to it (live scans from then on),
 * disconnecting, and Download data for earlier punches. A device shows up here on its first contact;
 * nothing it sends is stored until it's connected.
 */
export default function AttendanceDevicesPanel({ canEdit, unmatchedCount = 0, aside = null }) {
  const devices = useAttendanceDevices();
  return (
    <DataState compact state={devices} loadingLabel="Loading devices…" errorTitle="Unable to load attendance devices.">
      {() => <DeviceList data={devices.data} canEdit={canEdit} unmatchedCount={unmatchedCount} aside={aside} />}
    </DataState>
  );
}

function DeviceList({ data, canEdit, unmatchedCount, aside }) {
  const { devices, server } = data;
  const now = useNow(15_000);
  // The open dialog: { kind: 'connect' | 'disconnect' | 'download' | 'remove', id }. The dialogs
  // read the device from the list by id, so they follow it as it changes (live updates, polling).
  const [dialog, setDialog] = useState(null);
  const open = (kind, device) => setDialog({ kind, id: device.id });
  const close = useCallback(() => setDialog(null), []);
  const current = dialog && devices.find((d) => d.id === dialog.id);
  const addresses = server.addresses.length ? server.addresses : ["this computer's IP address"];

  const states = devices.map((device) => deviceState(device, now).key);
  const stats = [
    { label: 'Devices', value: devices.length, note: 'have made contact', color: 'var(--mantine-color-blue-6)' },
    { label: 'Connected', value: states.filter((s) => s !== 'disconnected').length, note: 'their scans come in live', color: 'var(--mantine-color-teal-6)' },
    { label: 'Online now', value: states.filter((s) => s === 'connected').length, note: 'in touch in the last 2 min', color: 'var(--mantine-color-grape-6)' },
    { label: 'Unmatched User IDs', value: unmatchedCount, note: 'punches no employee has', color: 'var(--mantine-color-orange-6)' },
  ];

  return (
    <div className={layout.page}>
      <StatStrip stats={stats} />

      <div className={classes.split}>
        <section className={classes.section}>
          <div className={layout.cardHead}>
            <div className={layout.cardTitle}>
              <Text fw={700}>Setting up a device</Text>
              <Text size="xs" c="dimmed">
                Fingerprint and face scans alike
              </Text>
            </div>
          </div>
          <ol className={classes.steps}>
            <li>
              On the device, open <b>Comm. › Cloud Server Setting</b> (ADMS).
            </li>
            <li>
              Server address{' '}
              {addresses.map((address, i) => (
                <span key={address}>
                  {i > 0 && ' or '}
                  <Code>{address}</Code>
                </span>
              ))}
              , port <Code>{server.port ?? 5000}</Code>, HTTPS off.
            </li>
            <li>It appears under Devices once it makes contact. Connect to it to receive its scans live.</li>
            <li>
              Each person&apos;s User ID on the device must be their ID number (User ID 2 for ID number 2). Download data
              fetches earlier punches.
            </li>
          </ol>
        </section>
        {aside}
      </div>

      <section className={`${classes.section} ${classes.ruled}`}>
        <div className={layout.sectionHead}>
          <Text fw={700}>Devices</Text>
          <Text size="xs" c="dimmed">
            Every device that has contacted this computer.
          </Text>
        </div>
        {devices.length === 0 ? (
          <div className={layout.empty}>No device has made contact yet.</div>
        ) : (
          <div className={classes.deviceList}>
            {devices.map((device) => {
              const state = deviceState(device, now);
              const download = downloadStatus(device);
              return (
                <div key={device.id} className={classes.deviceRow}>
                  <div className={layout.cardHead}>
                    <div className={layout.cardTitle}>
                      <Text fw={700} truncate>
                        {labelOf(device)}
                      </Text>
                      <Text size="xs" c="dimmed" truncate>
                        {labelOf(device) !== device.serialNumber && `${device.serialNumber} · `}
                        Last contact {lastContact(device.lastSeenAt)}
                        {device.lastAddress && ` · ${device.lastAddress}`}
                      </Text>
                    </div>
                    <Badge size="sm" variant="light" color={state.color} className={layout.cardActions}>
                      {state.label}
                    </Badge>
                  </div>
                  {download && (
                    <Text size="xs" c={download.color}>
                      {download.text}
                    </Text>
                  )}
                  {canEdit && (
                    <Group gap={6} wrap="wrap">
                      {device.allowed ? (
                        <Button variant="light" color="gray" size="xs" onClick={() => open('disconnect', device)}>
                          Disconnect
                        </Button>
                      ) : (
                        <Button variant="light" size="xs" onClick={() => open('connect', device)}>
                          Connect
                        </Button>
                      )}
                      <Button
                        variant="light"
                        size="xs"
                        disabled={state.key !== 'connected'}
                        title={state.key === 'connected' ? undefined : 'Connect to the device first'}
                        onClick={() => open('download', device)}
                      >
                        Download data…
                      </Button>
                      <Button variant="subtle" size="xs" onClick={() => open('rename', device)}>
                        Rename
                      </Button>
                      <Button variant="subtle" color="red" size="xs" onClick={() => open('remove', device)}>
                        Remove
                      </Button>
                    </Group>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Each dialog is mounted only while open, so it starts from its first step every time. */}
      {dialog?.kind === 'connect' && current && <ConnectDialog device={current} server={server} onClose={close} />}
      {dialog?.kind === 'disconnect' && current && <DisconnectDialog device={current} onClose={close} />}
      {dialog?.kind === 'download' && current && <DownloadDialog device={current} onClose={close} />}
      {dialog?.kind === 'remove' && current && <RemoveDialog device={current} onClose={close} />}
      {dialog?.kind === 'rename' && current && <RenameDialog device={current} onClose={close} />}
    </div>
  );
}

/** A dialog that, while something is under way, can't be dismissed (no ×, outside click or Escape). */
function DeviceModal({ title, busy, onClose, children }) {
  return (
    <Modal
      opened
      onClose={busy ? () => {} : onClose}
      title={<Text fw={600}>{title}</Text>}
      centered
      radius="lg"
      withCloseButton={!busy}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
    >
      {children}
    </Modal>
  );
}

function Waiting({ children }) {
  return (
    <Group gap="sm" wrap="nowrap" py="xs">
      <Loader size="sm" />
      <Text size="sm">{children}</Text>
    </Group>
  );
}

/**
 * Connect: switches the device on, then waits — the dialog stays open — until it checks in, which
 * confirms the connection (devices check in every few seconds). From then on its scans arrive
 * live. If it doesn't check in for a while, says what to look at; connecting can be called off.
 */
function ConnectDialog({ device, server, onClose }) {
  const [step, setStep] = useState('ask'); // ask → waiting → connected
  const [since, setSince] = useState(0);
  const connect = useAsyncAction();
  const cancel = useAsyncAction();
  const now = useNow(1_000);
  useDevicesPolling(step === 'waiting');

  const confirmed = step !== 'ask' && isConfirmed(device);
  useEffect(() => {
    if (!confirmed) return undefined;
    const timer = setTimeout(onClose, 1200); // show "Connected" for a moment
    return () => clearTimeout(timer);
  }, [confirmed, onClose]);

  const start = async () => {
    if (!(await connect.run(() => setDeviceAllowed(device.id, true)))) {
      setSince(Date.now());
      setStep('waiting');
    }
  };
  const slow = step === 'waiting' && !confirmed && now - since > CONNECT_PATIENCE_MS;

  return (
    <DeviceModal title={`Connect to ${labelOf(device)}`} busy={step === 'waiting' && !confirmed} onClose={onClose}>
      <Stack gap="sm">
        {step === 'ask' && (
          <>
            <Text size="sm">
              Once connected, each fingerprint or face scan on this device is received as it happens. Punches made before now
              aren&apos;t taken in; use <b>Download data</b> for those.
            </Text>
            {connect.error && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
                {getErrorMessage(connect.error)}
              </Alert>
            )}
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button loading={connect.pending} onClick={start}>
                Connect
              </Button>
            </Group>
          </>
        )}
        {step === 'waiting' && confirmed && (
          <Alert color={STATUS_COLORS.success} variant="light" radius="md">
            Connected. New scans on {labelOf(device)} are received from now on.
          </Alert>
        )}
        {step === 'waiting' && !confirmed && (
          <>
            <Waiting>Waiting for {labelOf(device)} to check in… Devices check in every few seconds.</Waiting>
            {slow && (
              <Alert color={STATUS_COLORS.warning} variant="light" radius="md">
                It hasn&apos;t checked in yet. Check that it&apos;s on, on the same network as this computer, and that its Cloud
                Server Setting points to {server.addresses[0] ?? 'this computer'}, port {server.port ?? 5000}.
              </Alert>
            )}
            {cancel.error && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
                {getErrorMessage(cancel.error)}
              </Alert>
            )}
            <Group justify="flex-end" gap="xs">
              <Button
                variant="default"
                loading={cancel.pending}
                onClick={async () => {
                  if (!(await cancel.run(() => setDeviceAllowed(device.id, false)))) onClose();
                }}
              >
                Cancel connecting
              </Button>
              {slow && <Button onClick={() => setSince(Date.now())}>Keep waiting</Button>}
            </Group>
          </>
        )}
      </Stack>
    </DeviceModal>
  );
}

/** Disconnect: asks first, then waits (the dialog stays open) until the device is switched off. */
function DisconnectDialog({ device, onClose }) {
  const disconnect = useAsyncAction();
  const [started, setStarted] = useState(false);
  const done = started && !device.allowed;
  useEffect(() => {
    if (done) onClose();
  }, [done, onClose]);

  return (
    <DeviceModal title={`Disconnect from ${labelOf(device)}?`} busy={disconnect.pending || (started && !done)} onClose={onClose}>
      <Stack gap="sm">
        <Text size="sm">
          Its scans stop being received. Scans made while it&apos;s disconnected aren&apos;t taken in when you connect again;
          use <b>Download data</b> for that time.
        </Text>
        {disconnect.pending || (started && !done) ? <Waiting>Disconnecting…</Waiting> : null}
        {disconnect.error && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {getErrorMessage(disconnect.error)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" disabled={disconnect.pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={disconnect.pending}
            onClick={async () => {
              setStarted(true);
              if (await disconnect.run(() => setDeviceAllowed(device.id, false))) setStarted(false);
            }}
          >
            Disconnect
          </Button>
        </Group>
      </Stack>
    </DeviceModal>
  );
}

/**
 * Download data: asks the connected device for its punches between two days, then waits — the
 * dialog stays open — while it collects the request (when it next checks in) and sends them,
 * counting what arrives, until it has answered and nothing more has come for a few seconds. Punches
 * already here are skipped; ones whose employee is gone come back as unmatched punches.
 */
function DownloadDialog({ device, onClose }) {
  const today = new Date();
  const [from, setFrom] = useState(dateKey(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(dateKey(today));
  const [cmdId, setCmdId] = useState(null); // the request, once made
  const [since, setSince] = useState(0);
  const send = useAsyncAction();
  const fieldErrors = getFieldErrors(send.error);
  const now = useNow(1_000);

  const command = cmdId && device.commands?.find((c) => c.cmdId === cmdId);
  const answered = command && (command.status === 'done' || command.status === 'failed');
  const lastActivity = command && Math.max(new Date(command.lastDataAt ?? 0).getTime(), new Date(command.doneAt ?? 0).getTime(), since);
  const finished = Boolean(answered && now - lastActivity >= DOWNLOAD_QUIET_MS);
  // No answer yet: give up waiting after a while (the request stays with the device).
  const silent = Boolean(command && !answered && !command.lastDataAt && now - since > DOWNLOAD_PATIENCE_MS);
  const busy = Boolean(cmdId) && !finished && !silent;
  useDevicesPolling(busy);

  const submit = async (event) => {
    event.preventDefault();
    let latest = null;
    const failure = await send.run(async () => {
      const saved = await fetchFromDevice(device.id, { from, to });
      latest = [...saved.commands].reverse().find((c) => c.kind === 'fetch');
    });
    if (!failure && latest) {
      setSince(Date.now());
      setCmdId(latest.cmdId);
    }
  };

  return (
    <DeviceModal title={`Download data from ${labelOf(device)}`} busy={busy} onClose={onClose}>
      {!cmdId ? (
        <form onSubmit={submit} noValidate>
          <Stack gap="sm">
            <Text size="sm">
              The device is asked for its punches on these days and sends them over. Punches already here are skipped. It
              can only send what it still has in its memory.
            </Text>
            <Group grow gap="sm">
              <TextInput label="From" type="date" variant="filled" value={from} error={fieldErrors.from} onChange={(e) => setFrom(e.currentTarget.value)} />
              <TextInput label="To" type="date" variant="filled" value={to} error={fieldErrors.to} onChange={(e) => setTo(e.currentTarget.value)} />
            </Group>
            {send.error && !fieldErrors.from && !fieldErrors.to && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
                {fieldErrors.device ?? getErrorMessage(send.error)}
              </Alert>
            )}
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={send.pending}>
                Download
              </Button>
            </Group>
          </Stack>
        </form>
      ) : (
        <Stack gap="sm">
          {busy && (
            <Waiting>
              {!command || command.status === 'queued'
                ? 'Waiting for the device to collect the request…'
                : `Receiving punches… ${plural(command.received ?? 0, 'punch')} so far, ${command.added ?? 0} new.`}
            </Waiting>
          )}
          {finished &&
            (command.status === 'failed' && !command.received ? (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md">
                The device couldn&apos;t do it (code {command.returnCode}). Its firmware may not support downloading by date.
              </Alert>
            ) : command.received ? (
              <Alert color={STATUS_COLORS.success} variant="light" radius="md">
                Done: {plural(command.received, 'punch')} received, {command.added ?? 0} new
                {command.added < command.received ? ' (the rest were already here)' : ''}. The
                attendance for those days is up to date.
              </Alert>
            ) : (
              <Alert color={STATUS_COLORS.info} variant="light" radius="md">
                Done: the device had no punches for those days (or no longer has them).
              </Alert>
            ))}
          {silent && (
            <Alert color={STATUS_COLORS.warning} variant="light" radius="md">
              The device hasn&apos;t answered yet. The request stays with it; if it arrives later, its punches are still taken
              in.
            </Alert>
          )}
          {!busy && (
            <Group justify="flex-end">
              <Button onClick={onClose}>Close</Button>
            </Group>
          )}
        </Stack>
      )}
    </DeviceModal>
  );
}

function RemoveDialog({ device, onClose }) {
  const remove = useAsyncAction();
  return (
    <DeviceModal title="Remove device?" busy={remove.pending} onClose={onClose}>
      <Stack gap="sm">
        <Text size="sm">
          <b>{labelOf(device)}</b> is taken off this list; the punches it already sent are kept. If it contacts the app
          again it reappears, disconnected.
        </Text>
        {remove.error && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {getErrorMessage(remove.error)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={remove.pending}
            onClick={async () => {
              if (!(await remove.run(() => removeAttendanceDevice(device.id)))) {
                onClose();
                notify.success(`${device.name || 'The device'} removed`);
              }
            }}
          >
            Remove
          </Button>
        </Group>
      </Stack>
    </DeviceModal>
  );
}

/** Rename: what the device is called here. Blank goes back to the name it gives itself. */
function RenameDialog({ device, onClose }) {
  const [name, setName] = useState(device.name ?? '');
  const save = useAsyncAction();
  const submit = async (event) => {
    event.preventDefault();
    const failure = await save.run(() => renameAttendanceDevice(device.id, name.trim()));
    if (!failure) {
      onClose();
      notify.success('Device renamed');
    }
  };
  return (
    <DeviceModal title="Rename device" busy={save.pending} onClose={onClose}>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput
            label="Name"
            description={`Serial number ${device.serialNumber}`}
            placeholder={device.reportedName || device.serialNumber}
            maxLength={60}
            data-autofocus
            value={name}
            error={save.error ? getFieldErrors(save.error).name ?? getErrorMessage(save.error) : undefined}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={onClose} disabled={save.pending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.pending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </DeviceModal>
  );
}
