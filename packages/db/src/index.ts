import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

// Create per operation/request; callers must await pool.end() in a finally block.
export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  return { db: drizzle(pool), pool };
}
