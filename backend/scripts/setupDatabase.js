import mongoose from 'mongoose';

/**
 * The installer's first database step (installer/setup/Install-HHESMS.ps1), on a MongoDB that
 * doesn't ask for passwords yet — straight after installing it, before password checks are
 * switched on. Creates the two accounts of PRODUCTION.md 1.4, or gives them these passwords if
 * they're already there:
 *
 *   dbadmin — administers MongoDB (root);
 *   hhesms  — what the app uses, only its own database (readWrite on hhesms).
 *
 * The passwords come from the environment, never the command line:
 *
 *   DB_ADMIN_PASSWORD=… DB_APP_PASSWORD=… node scripts/setupDatabase.js [mongodb://127.0.0.1:27017]
 *
 * Exits 3 when MongoDB already asks for a password: it was set up before, and the existing
 * backend\.env (with the app's password) is needed instead.
 */
const uri = process.argv[2] || 'mongodb://127.0.0.1:27017';
const adminPassword = process.env.DB_ADMIN_PASSWORD;
const appPassword = process.env.DB_APP_PASSWORD;

if (!adminPassword || !appPassword) {
  console.error('Set DB_ADMIN_PASSWORD and DB_APP_PASSWORD.');
  process.exit(2);
}

async function ensureUser(db, user, pwd, roles) {
  const { users } = await db.command({ usersInfo: user });
  if (users.length > 0) await db.command({ updateUser: user, pwd, roles });
  else await db.command({ createUser: user, pwd, roles });
  console.log(`${users.length > 0 ? 'Updated' : 'Created'} the "${user}" account.`);
}

try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const client = mongoose.connection.getClient();
  await ensureUser(client.db('admin'), 'dbadmin', adminPassword, ['root']);
  await ensureUser(client.db('hhesms'), 'hhesms', appPassword, [{ role: 'readWrite', db: 'hhesms' }]);
} catch (error) {
  if (error?.codeName === 'Unauthorized' || error?.code === 13) {
    console.error('MongoDB already asks for a password: it was set up before. Keep (or restore) the existing backend\\.env.');
    process.exitCode = 3;
  } else {
    console.error(`Database setup failed: ${error.message}`);
    process.exitCode = 1;
  }
} finally {
  await mongoose.disconnect().catch(() => {});
}
