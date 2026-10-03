import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { simulationDbArg, simulationUri } from '../src/seed/simulationTarget.js';

/**
 * `npm run dev:sim` — the API (like `npm run dev`) but on the simulation database that
 * `npm run simulate` filled, so the real one is never touched. `-- --db=name` picks another one.
 *
 * MONGODB_URI is switched before the app's config loads (a real environment variable wins over
 * .env), which is why the server is imported afterwards.
 */
const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

try {
  if (process.env.NODE_ENV === 'production') throw new Error('The simulation is for development only.');
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required (see .env.example).');
  process.env.MONGODB_URI = simulationUri(process.env.MONGODB_URI, simulationDbArg(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

await import('../src/server.js');
