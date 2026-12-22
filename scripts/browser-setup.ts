import { createDatabase } from '../packages/db/src/index.js';
import { migrateDatabase, seedDatabase } from '../packages/db/src/setup.js';
import { seedAssistantBrowserProposal } from '../e2e/assistant-fixtures.js';

export default async function setupBrowserDatabase() {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error('TEST_DATABASE_URL is required');
  const url = new URL(connectionString);
  if (
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.port !== '54330' ||
    url.pathname !== '/odyssey_test'
  ) {
    throw new Error('Browser setup requires the isolated test database');
  }
  const { pool } = createDatabase(connectionString);
  try {
    await migrateDatabase(pool);
    await seedDatabase(pool);
    await seedAssistantBrowserProposal(pool);
  } finally {
    await pool.end();
  }
}
