import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { ADMIN_ROLE } from '../src/lib/domain.js';
import { HttpError } from '../src/lib/httpErrors.js';
import { logger } from '../src/lib/logger.js';
import { createUser, ensureEssentialRecords, resetPassword } from '../src/services/userService.js';

/**
 * Sets up a real (production) database without the sample data: creates an Admin account plus
 * the records the app can't work without. Also the way back in if every admin is locked out.
 *
 *   npm run create-admin -- --username=jdoe --name="Juan Dela Cruz" [--email=jdoe@hospital.ph]
 *   npm run create-admin -- --username=jdoe --reset-password
 *
 * The password is asked for interactively (typing is hidden) — never pass it as an argument,
 * where it would end up in shell history. For automation, set ADMIN_PASSWORD in the environment.
 */

function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (match) args[match[1]] = match[2] ?? true;
  }
  return args;
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new Error('No terminal to ask for the password — set ADMIN_PASSWORD instead.'));
      return;
    }
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          stdout.write('\n');
          process.exit(130); // Ctrl+C
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

async function readPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const first = await promptHidden('New password: ');
  const second = await promptHidden('Repeat password: ');
  if (first !== second) throw new Error('The passwords did not match — nothing was changed.');
  return first;
}

const args = parseArgs(process.argv.slice(2));
const usage =
  'Usage: npm run create-admin -- --username=<name> --name="<full name>" [--email=<email>]\n' +
  '       npm run create-admin -- --username=<name> --reset-password';

try {
  assertConfig();
  if (typeof args.username !== 'string' || !args.username) throw new Error(`--username is required.\n${usage}`);
  if (!args['reset-password'] && (typeof args.name !== 'string' || !args.name)) throw new Error(`--name is required.\n${usage}`);

  const password = await readPassword();
  await connectDatabase(config.mongodbUri);

  if (args['reset-password']) {
    const user = await resetPassword(args.username, password);
    logger.info(`Password reset for "${user.username}" (role: ${user.role}).`);
  } else {
    const created = await ensureEssentialRecords();
    if (created.length > 0) logger.info(`Created ${created.join(', ')}.`);
    const user = await createUser({
      name: args.name,
      username: args.username,
      email: typeof args.email === 'string' ? args.email : '',
      password,
      role: ADMIN_ROLE,
      scope: { limited: false, departmentIds: [] },
    });
    logger.info(`Admin account "${user.username}" created. Sign in and set up departments, positions and users from the app.`);
  }
} catch (error) {
  const details = error instanceof HttpError && error.fields ? ` ${Object.values(error.fields).join(' ')}` : '';
  logger.error(`${error.message}${details}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
