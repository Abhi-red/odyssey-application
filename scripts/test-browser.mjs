import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

process.loadEnvFile('.env');
const testDatabase = process.env.TEST_DATABASE_URL;
if (!testDatabase) throw new Error('TEST_DATABASE_URL is required');
const url = new URL(testDatabase);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  url.port !== '54330' ||
  url.pathname !== '/odyssey_test' ||
  testDatabase === process.env.DATABASE_URL
) {
  throw new Error(
    'Browser tests require the isolated local PostgreSQL test database',
  );
}
writeFileSync(
  'apps/api/.dev.vars.smoke',
  `DATABASE_URL=${JSON.stringify(testDatabase)}\nAI_PROVIDER="openai"\nOPENAI_API_KEY=""\nOPENAI_MODEL=""\nANTHROPIC_API_KEY=""\nANTHROPIC_MODEL=""\n`,
);
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/ms-playwright');
process.env.WRANGLER_SEND_METRICS = 'false';
const require = createRequire(import.meta.url);
const browserEnvironment = { ...process.env };
delete browserEnvironment.OPENAI_API_KEY;
delete browserEnvironment.OPENAI_MODEL;
delete browserEnvironment.ANTHROPIC_API_KEY;
delete browserEnvironment.ANTHROPIC_MODEL;
delete browserEnvironment.AI_PROVIDER;
const result = spawnSync(
  process.execPath,
  [require.resolve('@playwright/test/cli'), 'test'],
  { stdio: 'inherit', env: browserEnvironment },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
