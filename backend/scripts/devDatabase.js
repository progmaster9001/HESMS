import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

/**
 * A portable MongoDB for local development — no system install needed. Runs the official mongod
 * binary (downloaded by mongodb-memory-server into its cache on first use) on 127.0.0.1:27017 and
 * keeps the data in backend/.mongo-data/, so it survives restarts.
 *
 *   npm run db:dev     (leave it running; Ctrl+C to stop)
 *
 * Point MONGODB_URI at mongodb://127.0.0.1:27017/hhesms. For production use a real MongoDB server
 * (or Atlas) instead.
 */
const port = Number(process.env.DEV_MONGO_PORT || 27017);
const dbPath = fileURLToPath(new URL('../.mongo-data', import.meta.url));
mkdirSync(dbPath, { recursive: true });

const server = await MongoMemoryServer.create({
  instance: { port, ip: '127.0.0.1', dbPath, storageEngine: 'wiredTiger' },
});

console.log(`Development MongoDB running at mongodb://127.0.0.1:${port}/ (data in ${dbPath})`);
console.log('Press Ctrl+C to stop.');

const stop = async () => {
  await server.stop({ doCleanup: false }); // keep the data files
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
