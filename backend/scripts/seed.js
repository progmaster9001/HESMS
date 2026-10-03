import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { logger } from '../src/lib/logger.js';
import { seedDatabase } from '../src/seed/seed.js';

/**
 * npm run seed                  → load the sample data into an EMPTY database
 * npm run seed -- --reset       → wipe the app's data first, then load it (refused in production)
 * npm run seed -- --stress=50   → also add 50 extra employees per department (layout testing)
 *
 * The sample sign-in accounts are listed in README.md — they are deliberately not printed here.
 */
const args = process.argv.slice(2);
const reset = args.includes('--reset');
const stress = Number(args.find((a) => a.startsWith('--stress='))?.split('=')[1] ?? 0) || 0;

try {
  assertConfig();
  if (config.isProduction) {
    throw new Error('Sample data is for development only. To set up a production database, run `npm run create-admin`.');
  }
  await connectDatabase(config.mongodbUri);
  const counts = await seedDatabase({ reset, stress });
  logger.info(`Seeded ${Object.entries(counts).map(([name, n]) => `${n} ${name}`).join(', ')}.`);
  logger.info('Sample sign-in accounts are listed in README.md — change their passwords before real use.');
} catch (error) {
  logger.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
