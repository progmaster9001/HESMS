// Test environment first — config/env.js reads these when it's imported.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://placeholder/overridden-in-startTestApp';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.SESSION_SECRET = 'test-secret-that-is-long-enough-for-validation-123';

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: request } = await import('supertest');
const { createApp } = await import('../src/app.js');
const { connectDatabase, disconnectDatabase } = await import('../src/config/database.js');
const { seedDatabase } = await import('../src/seed/seed.js');

/**
 * Each test file gets its own throwaway MongoDB (in memory) and a fresh copy of the sample data:
 *
 *   const ctx = await startTestApp();      // in before()
 *   const admin = await ctx.signIn();       // a supertest agent holding the session cookie
 *   await ctx.reset();                      // back to the sample data
 *   await ctx.stop();                       // in after()
 */
export async function startTestApp() {
  const mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri('hhesms-test'));
  await seedDatabase({ reset: true });
  const app = createApp(); // MemoryStore sessions are fine for tests

  return {
    app,
    request: () => request(app),
    async signIn(username = 'admin', password = { admin: 'admin123', hr: 'hr12345', user: 'user1234' }[username]) {
      const agent = request.agent(app);
      await agent.post('/api/auth/login').send({ username, password }).expect(200);
      return agent;
    },
    reset: () => seedDatabase({ reset: true }),
    async stop() {
      await disconnectDatabase();
      await mongod.stop();
    },
  };
}

/** The first record in a list response matching `predicate`. */
export const pick = (res, predicate) => res.body.data.find(predicate);
