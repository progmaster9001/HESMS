/**
 * Where simulated data goes: the same MongoDB server as MONGODB_URI, but a separate database
 * (default "hhesms_sim"), so a simulation can never overwrite real records. Shared by
 * `npm run simulate` and `npm run dev:sim`.
 *
 * Deliberately has no imports: devSim.js uses it before the app's config is loaded.
 */
export const DEFAULT_SIMULATION_DB = 'hhesms_sim';

/** The database name in a MongoDB connection string ('' when it names none). */
export function databaseName(uri) {
  return decodeURIComponent(new URL(uri).pathname.replace(/^\//, ''));
}

/**
 * `baseUri` pointed at database `dbName` instead (credentials and options kept). Throws unless
 * the name is a valid MongoDB database name that contains "sim" and differs from the one
 * `baseUri` already uses — the guard that keeps a simulation away from your real data.
 */
export function simulationUri(baseUri, dbName = DEFAULT_SIMULATION_DB) {
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(dbName)) {
    throw new Error(`"${dbName}" isn't a valid database name (letters, numbers, _ and - only).`);
  }
  if (!/sim/i.test(dbName)) {
    throw new Error(`The simulation database's name must contain "sim" (got "${dbName}"), so it can't be mistaken for real data.`);
  }
  const url = new URL(baseUri);
  if (databaseName(baseUri).toLowerCase() === dbName.toLowerCase()) {
    throw new Error(`"${dbName}" is the database MONGODB_URI already uses. Pick another name for the simulation.`);
  }
  url.pathname = `/${dbName}`;
  return url.toString();
}

/** `--db=name` from a script's arguments, or the default. */
export function simulationDbArg(argv) {
  return argv.find((a) => a.startsWith('--db='))?.slice('--db='.length) || DEFAULT_SIMULATION_DB;
}
