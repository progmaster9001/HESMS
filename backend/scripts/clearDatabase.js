import mongoose from 'mongoose';

/**
 * Part of restore-database.ps1, not for use on its own: between the backup of the current data and
 * the restore, drops every collection in MONGODB_URI's database, so what's restored is all that's
 * left (no collection newer than the backup lingers). The connection string comes from the
 * environment, never an argument, where other programs on the PC could see its password.
 */
const uri = process.env.MONGODB_URI;

try {
  if (!uri) throw new Error('MONGODB_URI is not set.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  const db = mongoose.connection.db;
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((name) => !name.startsWith('system.'));
  for (const name of names) await db.dropCollection(name);
  console.log(`Cleared the "${db.databaseName}" database (${names.length} collections).`);
} catch (error) {
  console.error(`Not cleared: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect().catch(() => {});
}
