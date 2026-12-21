import { createDatabase } from '../src/index';
import { seedDatabase } from '../src/setup';
try {
  process.loadEnvFile('../../.env');
} catch {
  /* Environment may be provided by the caller. */
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const { pool } = createDatabase(url);
try {
  await seedDatabase(pool);
  console.log('Seed data ready');
} finally {
  await pool.end();
}
