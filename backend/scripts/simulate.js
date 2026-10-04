import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { assertConfig, config } from '../src/config/env.js';
import { logger, redactUri } from '../src/lib/logger.js';
import { simulateDatabase } from '../src/seed/simulate.js';
import { simulationDbArg, simulationUri } from '../src/seed/simulationTarget.js';

/**
 * Fills a SEPARATE database with a simulated, production-sized hospital (development only):
 *
 *   npm run simulate                                   → 250 employees, the last 6 months through the end
 *                                                        of this one (May–October from October), database "hhesms_sim"
 *   npm run simulate -- --employees=400 --months=12    → bigger / longer
 *   npm run simulate -- --ahead=2                      → 2 more months after this one (to December)
 *   npm run simulate -- --seed=7                       → a different (but repeatable) hospital
 *   npm run simulate -- --db=hhesms_sim2               → another simulation database
 *
 * Same MongoDB server as MONGODB_URI, never the same database: the name must contain "sim" and
 * differ from MONGODB_URI's. That database is replaced each run. Then `npm run dev:sim` serves it.
 */
const args = process.argv.slice(2);
const numberArg = (name, fallback, min, max) => {
  const raw = args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`--${name} must be a whole number from ${min} to ${max} (got "${raw}").`);
  }
  return value;
};

try {
  assertConfig();
  if (config.isProduction) throw new Error('Simulated data is for development only.');
  const employees = numberArg('employees', 250, 30, 3000);
  const months = numberArg('months', 6, 1, 24);
  const ahead = numberArg('ahead', 0, 0, 12);
  const seed = numberArg('seed', 1, 0, 2 ** 31 - 1);
  const uri = simulationUri(config.mongodbUri, simulationDbArg(args));

  logger.info(`Building a simulated hospital in ${redactUri(uri)} — its current contents will be replaced.`);
  await connectDatabase(uri);
  const started = Date.now();
  const { counts, window } = await simulateDatabase({ employees, months, ahead, seed });
  logger.info(`Simulated ${Object.entries(counts).map(([name, n]) => `${n} ${name}`).join(', ')}.`);
  logger.info(`Schedules and attendance cover ${window.from} to ${window.to} (today ${window.today}), in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  logger.info('Serve it with `npm run dev:sim`. Sign-in accounts are listed in README.md.');
} catch (error) {
  logger.error(`Simulation failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase().catch(() => {});
}
