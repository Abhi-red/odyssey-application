import { createDatabase } from '../../packages/db/src/index.js';

// Every destructive fixture operation must call this guard first. Never fall back
// to DATABASE_URL: that connection belongs to the developer's persistent data.
export function isolatedDatabaseUrl(): string {
  process.loadEnvFile('.env');
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error('TEST_DATABASE_URL is required');
  const url = new URL(connectionString);
  if (
    url.protocol !== 'postgresql:' ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.port !== '54330' ||
    url.pathname !== '/odyssey_test' ||
    connectionString === process.env.DATABASE_URL
  ) {
    throw new Error('Ordering tests require the dedicated local test database');
  }
  return connectionString;
}

export function orderingDatabase() {
  return createDatabase(isolatedDatabaseUrl());
}

export class FixedClock {
  constructor(private instant: string) {}

  now(): Date {
    return new Date(this.instant);
  }

  set(instant: string): void {
    if (!Number.isFinite(Date.parse(instant))) {
      throw new Error('Invalid fixed test instant');
    }
    this.instant = instant;
  }
}
