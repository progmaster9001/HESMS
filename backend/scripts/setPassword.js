import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { HttpError } from '../src/lib/httpErrors.js';
import { logger } from '../src/lib/logger.js';
import { setPassword } from '../src/services/userService.js';
import { readNewPassword } from './terminal.js';

/**
 * Gives any account a new password, from the server's command line:
 *
 *   npm run set-password -- --username=jdoe                 # must meet the password rules
 *   npm run set-password -- --username=jdoe --allow-weak    # skips the rules (any 1–200 characters)
 *
 * The password is typed twice, hidden — never an argument, where it would end up in the shell's
 * history. (For automation, set NEW_PASSWORD in the environment instead.) The account is signed out
 * everywhere, so anyone still signed in with the old password is out. A deactivated account stays
 * deactivated — reactivate it on the Users page, or use `npm run create-admin -- --reset-password`,
 * the way back in for a locked-out admin, which also reactivates.
 *
 * The rules (backend/src/lib/passwords.js): at least 8 characters, a letter and a number, not
 * containing the username, not a well-known password. --allow-weak is the administrator's
 * deliberate choice to set one that doesn't meet them; it says which rule was skipped.
 */
function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (match) args[match[1]] = match[2] ?? true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const usage = 'Usage: npm run set-password -- --username=<name> [--allow-weak]';

try {
  assertConfig();
  if (typeof args.username !== 'string' || !args.username) throw new Error(`--username is required.\n${usage}`);
  const allowWeak = args['allow-weak'] === true;

  const password = await readNewPassword('NEW_PASSWORD');
  await connectDatabase(config.mongodbUri);
  const { user, weak, sessionsEnded } = await setPassword(args.username, password, { allowWeak });

  logger.info(`New password set for "${user.username}" (role: ${user.role}).`);
  if (weak) logger.warn(`It doesn't meet the password rules (${weak}) — set anyway, as --allow-weak asked.`);
  logger.info(sessionsEnded > 0 ? `Signed out of ${sessionsEnded} session(s): they sign in again with the new password.` : 'They had no open sessions.');
  if (user.active === false) logger.warn('This account is deactivated: it still can\'t sign in until reactivated on the Users page.');
} catch (error) {
  const details = error instanceof HttpError && error.fields ? ` ${Object.values(error.fields).join(' ')}` : '';
  logger.error(`${error.message}${details}${error instanceof HttpError && error.fields?.password && !args['allow-weak'] ? ' (Add --allow-weak to set it anyway.)' : ''}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
