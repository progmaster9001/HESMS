import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * `npm run punch -- <User ID> [<User ID>…]` — pretends to be a biometric (fingerprint or face) device and sends punches
 * to the API running on this computer, the way a ZKTeco device does (ADMS push to /iclock). For
 * trying out attendance without a device:
 *
 *   npm run punch -- 2                         # User ID 2 (employee E-002) punches now
 *   npm run punch -- 2 --out                   # pressing the device's Check-Out key
 *   npm run punch -- 2 --face                  # a face scan instead of a fingerprint
 *   npm run punch -- 2 35                   # two employees punching at the same moment
 *   npm run punch -- 2 35 7 --every 3          # one after another, 3 seconds apart
 *   npm run punch -- 2:in 2:out --every 5      # the same employee in, then out 5 seconds later
 *   npm run punch -- 2 35 --at 14:00           # at 2:00 PM today (or --at "2026-10-04 14:00:00")
 *   npm run punch -- 2 --port 5055 --sn DEV-2  # another API port / device serial number
 *
 * `:in` / `:out` after a User ID is the device's Check-In / Check-Out key for that punch. The app
 * reads in or out from the employee's shift times first; the key only counts when no shift fits.
 * A snackbar only shows for punches made in the last 15 minutes, so ones sent with --at an earlier
 * time are stored without one.
 *
 * The first time, the test device appears on Settings › Biometric devices and its punches
 * are refused: Connect to it there (its Connect dialog waits for a check-in, which this script's
 * next run makes) and run the command again. Like a real device's backlog, a punch dated before it
 * was connected (--at an earlier time) isn't taken in. Punches are stored like real ones, so
 * point it at the simulation (`npm run dev:sim`), not the real database, unless you mean to.
 */
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'boolean', default: false },
    face: { type: 'boolean', default: false },
    at: { type: 'string' },
    every: { type: 'string', default: '0' },
    port: { type: 'string', default: process.env.PORT || '5000' },
    sn: { type: 'string', default: 'TEST-DEVICE' },
  },
});

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

// Made-up punches would land in real attendance: development only, like seed and simulate.
if (process.env.NODE_ENV === 'production') fail('Test punches are for development only (NODE_ENV=production).');

const punches = positionals.map((arg) => {
  const [pin, key = values.out ? 'out' : 'in'] = arg.split(':');
  if (!/^[A-Za-z0-9-]{1,32}$/.test(pin) || !['in', 'out'].includes(key)) fail(`"${arg}" isn't a User ID (like 2, 2:in or 2:out).`);
  return { pin, out: key === 'out' };
});
if (punches.length === 0) {
  fail('Usage: npm run punch -- <User ID>[:in|:out] … [--out] [--face] [--every <seconds>] [--at "HH:mm" | "YYYY-MM-DD HH:mm:ss"] [--port 5000] [--sn TEST-DEVICE]');
}

const every = Number(values.every);
if (!Number.isFinite(every) || every < 0 || every > 3600) fail('--every must be a number of seconds (0–3600).');

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** --at as a Date: "14:00", "14:00:30" (today) or "2026-10-04 14:00:00". */
function startTime() {
  if (!values.at) return null;
  const today = stamp(new Date()).slice(0, 10);
  const text = /^\d{1,2}:\d{2}(:\d{2})?$/.test(values.at) ? `${today} ${values.at}` : values.at;
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) fail('--at must look like "14:00" or "2026-10-04 14:00:00".');
  return new Date(`${match[1]}T${pad(match[2])}:${match[3]}:${match[4] ?? '00'}`);
}
const at = startTime();

const base = `http://localhost:${values.port}/iclock`;
const sn = encodeURIComponent(values.sn);
// The verify field says how they were identified: 1 fingerprint, 15 face (ZKTeco's numbering).
const line = ({ pin, out }, when) => `${pin}\t${stamp(when)}\t${out ? 1 : 0}\t${values.face ? 15 : 1}\t0\t0\t0`;
const describe = ({ pin, out }, when) =>
  `User ID ${pin} at ${stamp(when)}${values.face ? ' (face)' : ''}${out ? ' (Check-Out key)' : ''}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One upload of punch lines; false (with a message) if the device isn't accepted yet. */
async function send(lines) {
  const response = await fetch(`${base}/cdata?SN=${sn}&table=ATTLOG&Stamp=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: `${lines.join('\n')}\n`,
  });
  const reply = await response.text();
  if (response.status === 403) {
    console.log(`Device ${values.sn} isn't connected yet: Connect to it in Settings › Biometric devices, then run this again.`);
    return false;
  }
  if (!response.ok) throw new Error(`${response.status} ${reply}`);
  return true;
}

// (process.exitCode, not process.exit(): exiting while a connection is still open crashes Node on Windows.)
try {
  await fetch(`${base}/cdata?SN=${sn}&options=all`); // the handshake: makes the device known
  if (every === 0) {
    // All at once, as one upload (a device sends punches made together in one batch). The same
    // User ID twice gets one second more each time — the same person at the same second is one punch.
    const first = at ?? new Date();
    const timed = punches.map((punch, i) => ({ punch, when: new Date(first.getTime() + punches.slice(0, i).filter((p) => p.pin === punch.pin).length * 1000) }));
    if (await send(timed.map(({ punch, when }) => line(punch, when)))) {
      timed.forEach(({ punch, when }) => console.log(`Sent: ${describe(punch, when)}`));
    } else {
      process.exitCode = 2;
    }
  } else {
    for (const [i, punch] of punches.entries()) {
      if (i > 0) await sleep(every * 1000);
      // With --at, the times step by --every as well, so the punches stay apart.
      const when = at ? new Date(at.getTime() + i * every * 1000) : new Date();
      if (!(await send([line(punch, when)]))) {
        process.exitCode = 2;
        break;
      }
      console.log(`Sent: ${describe(punch, when)}`);
    }
  }
} catch (error) {
  console.error(
    `Could not reach the API on port ${values.port}: ${error.message}\n` +
      `Is it running? \`npm run dev\` and \`npm run dev:sim\` both use port ${process.env.PORT || '5000'} (PORT in .env); leave out --port for them.`
  );
  process.exitCode = 1;
}
