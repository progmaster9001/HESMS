import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * `npm run punch -- <User ID>` — pretends to be a fingerprint device and sends one punch to the
 * API running on this computer, the way a ZKTeco device does (ADMS push to /iclock). For trying
 * out attendance without a device:
 *
 *   npm run punch -- 2                                  # User ID 2 (employee E-002) punches now
 *   npm run punch -- 2 --out                            # pressing the device's Check-Out key
 *   npm run punch -- 2 --at "2026-10-04 06:05:00"       # a punch at another time
 *   npm run punch -- 2 --port 5055 --sn TEST-DEVICE     # another API port / device serial number
 *
 * The first time, the test device appears on Employee Management › Configuration and its punch is
 * refused: switch it on there and run the command again. Punches are stored like real ones, so
 * point it at the simulation (`npm run dev:sim`), not the real database, unless you mean to.
 */
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'boolean', default: false },
    at: { type: 'string' },
    port: { type: 'string', default: process.env.PORT || '5000' },
    sn: { type: 'string', default: 'TEST-DEVICE' },
  },
});

const pin = positionals[0];
if (!pin) {
  console.error('Usage: npm run punch -- <User ID> [--out] [--at "YYYY-MM-DD HH:mm:ss"] [--port 5000] [--sn TEST-DEVICE]');
  process.exit(1);
}

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const when =
  values.at ??
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(when)) {
  console.error('--at must look like "2026-10-04 06:05:00".');
  process.exit(1);
}

const base = `http://localhost:${values.port}/iclock`;
const sn = encodeURIComponent(values.sn);
try {
  await fetch(`${base}/cdata?SN=${sn}&options=all`); // the handshake: makes the device known
  const response = await fetch(`${base}/cdata?SN=${sn}&table=ATTLOG&Stamp=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: `${pin}\t${when}\t${values.out ? 1 : 0}\t1\t0\t0\t0\n`,
  });
  const reply = await response.text();
  // (process.exitCode, not process.exit(): exiting while a connection is still open crashes Node on Windows.)
  if (response.status === 403) {
    console.log(`Device ${values.sn} isn't accepted yet: switch it on in Employee Management › Configuration, then run this again.`);
    process.exitCode = 2;
  } else if (!response.ok) {
    throw new Error(`${response.status} ${reply}`);
  } else {
    console.log(`Sent: User ID ${pin} at ${when}${values.out ? ' (Check-Out key)' : ''} from ${values.sn} → ${reply}`);
  }
} catch (error) {
  console.error(
    `Could not reach the API on port ${values.port}: ${error.message}\n` +
      `Is it running? \`npm run dev\` and \`npm run dev:sim\` both use port ${process.env.PORT || '5000'} (PORT in .env); leave out --port for them.`
  );
  process.exitCode = 1;
}
