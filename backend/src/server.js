import MongoStore from 'connect-mongo';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { assertConfig, config } from './config/env.js';
import { logger, redactUri } from './lib/logger.js';
import { runMigrations } from './migrations/index.js';

/**
 * Starts the API: validate configuration → connect to MongoDB (exit with a clear message if it
 * can't) → listen. Ctrl+C / SIGTERM close the server and the database connection cleanly.
 */
async function start() {
  try {
    assertConfig();
  } catch (error) {
    logger.error(error.message);
    process.exit(1);
  }

  try {
    await connectDatabase(config.mongodbUri);
  } catch (error) {
    logger.error(
      `Could not connect to MongoDB at ${redactUri(config.mongodbUri)} — ${error.message}\n` +
        '  Is MongoDB running? For a local development database run `npm run db:dev` in another terminal.'
    );
    process.exit(1);
  }

  // Bring an existing database up to date with this version (see src/migrations), before any request.
  try {
    await runMigrations();
  } catch (error) {
    logger.error(`A data migration failed: ${error.message}`);
    process.exit(1);
  }

  const sessionStore = MongoStore.create({
    mongoUrl: config.mongodbUri,
    collectionName: 'sessions',
    ttl: 8 * 60 * 60,
    autoRemove: 'native',
  });

  const app = createApp({ sessionStore });
  const server = app.listen(config.port, () => {
    logger.info(`API listening on http://localhost:${config.port}/api (${config.nodeEnv})`);
    logger.info(`Allowed browser origins: ${config.clientOrigins.join(', ')}`);
  });

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received — shutting down`);
    server.close();
    await sessionStore.close().catch(() => {});
    await disconnectDatabase().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  // As a Windows service (the installer's service host) there are no signals: the host closes this
  // process's input to ask it to stop.
  if (process.env.STOP_ON_STDIN_CLOSE === '1') {
    process.stdin.on('end', () => shutdown('Service stop')).resume();
  }
}

process.on('unhandledRejection', (error) => logger.error('Unhandled promise rejection', error));

start();
