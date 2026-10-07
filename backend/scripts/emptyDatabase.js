import { createInterface } from 'node:readline/promises';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { logger } from '../src/lib/logger.js';
import { wipeDatabase } from '../src/seed/seed.js';
import { databaseName } from '../src/seed/simulationTarget.js';

/**
 * npm run db:empty            → delete ALL the app's data, leaving an empty database (asks first)
 * npm run db:empty -- --yes   → the same without asking (scripts)
 *
 * For starting over like a brand-new install, without the sample data: every record (employees,
 * schedules, shifts, punches, devices, settings, users), uploaded file and sign-in session goes.
 * Then `npm run create-admin` creates the first account and the essential records. Works on the
 * database in MONGODB_URI (.env), never the simulation ones, and is refused when NODE_ENV=production.
 * Before deleting anything it asks for that database's name to be typed, so the wrong one can't be
 * emptied by a slip.
 */
const yes = process.argv.slice(2).includes('--yes');

try {
  assertConfig();
  if (config.isProduction) throw new Error('Refusing to empty a production database.');
  const name = databaseName(config.mongodbUri);

  if (!yes) {
    if (!process.stdin.isTTY) throw new Error('No terminal to confirm in — add --yes to run it without asking.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    console.log(`This deletes ALL the data in the "${name}" database: employees, schedules, shifts, punches,`);
    console.log('devices, settings, users and uploaded files. It cannot be undone.');
    const answer = await prompt.question(`Type ${name} to continue (anything else cancels): `);
    prompt.close();
    if (answer.trim() !== name) {
      console.log('Cancelled — nothing was changed.');
      process.exit(0);
    }
  }

  await connectDatabase(config.mongodbUri);
  await wipeDatabase({ everything: true });
  logger.info(`The "${name}" database is empty.`);
  logger.info('Next: npm run create-admin -- --username=<name> --name="<full name>" to create the first account.');
} catch (error) {
  logger.error(`Not emptied: ${error.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
