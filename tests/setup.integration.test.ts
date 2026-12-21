import { afterAll, beforeAll, expect, test } from 'vitest';
import { createDatabase } from '../packages/db/src/index.js';

process.loadEnvFile('.env');
const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('TEST_DATABASE_URL is required');
const testUrl = new URL(connectionString);
if (
  !['127.0.0.1', 'localhost'].includes(testUrl.hostname) ||
  testUrl.port !== '54330' ||
  testUrl.pathname !== '/odyssey_test' ||
  connectionString === process.env.DATABASE_URL
) {
  throw new Error(
    'Setup integration test requires the isolated local test database',
  );
}
const { db, pool } = createDatabase(connectionString);
beforeAll(async () => {
  await pool.query('select 1');
});
afterAll(async () => {
  await pool.end();
});

test('PostgreSQL transactions roll back and Drizzle reads the real isolated database', async () => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      'create temporary table setup_probe (value integer not null)',
    );
    await client.query('insert into setup_probe values (42)');
    const result = await client.query<{ value: number }>(
      'select value from setup_probe',
    );
    expect(result.rows).toEqual([{ value: 42 }]);
    await client.query('rollback');
    const absent = await client.query<{ relation: string | null }>(
      "select to_regclass('pg_temp.setup_probe') as relation",
    );
    expect(absent.rows[0]?.relation).toBeNull();
  } finally {
    await client.query('rollback');
    client.release();
  }
  const { sql } = await import('drizzle-orm');
  const result = await db.execute(sql`select current_database() as database`);
  expect(result.rows[0]?.database).toBe('odyssey_test');
});
