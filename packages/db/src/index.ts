import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
export type DatabasePool = Pool;
export type OrderingTransaction = Parameters<
  Parameters<ReturnType<typeof drizzle>['transaction']>[0]
>[0];
export { Pool } from 'pg';
export { drizzle } from 'drizzle-orm/node-postgres';
export { eq, and, asc, desc, sql } from 'drizzle-orm';
export * from './schema';

// Create per operation/request; callers must await pool.end() in a finally block.
export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  return { db: drizzle(pool), pool };
}
