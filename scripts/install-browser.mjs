import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/ms-playwright');
const cli = require.resolve('@playwright/test/cli');
const result = spawnSync(process.execPath, [cli, 'install', 'chromium'], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
