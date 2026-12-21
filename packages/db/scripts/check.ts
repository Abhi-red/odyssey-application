import { createDatabase } from '../src/index.js';

process.loadEnvFile('../../.env');
for (const name of ['DATABASE_URL', 'TEST_DATABASE_URL'] as const) {
  const connectionString = process.env[name];
  if (!connectionString) throw new Error(`${name} is required`);
  const { pool } = createDatabase(connectionString);
  try {
    const result = await pool.query<{ database: string; version: string }>(
      'select current_database() as database, version() as version',
    );
    console.log(`${name}: connected to ${result.rows[0]?.database}`);
    console.log(result.rows[0]?.version);
  } finally {
    await pool.end();
  }
}
