import assert from 'node:assert/strict';
import { resolve } from 'node:path';

process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/ms-playwright');
const { chromium } = await import('@playwright/test');
const databaseResponse = await fetch('http://127.0.0.1:8787/health/database', {
  signal: AbortSignal.timeout(15000),
});
assert.equal(databaseResponse.status, 200, 'Worker must connect to PostgreSQL');
assert.deepEqual(await databaseResponse.json(), { status: 'ok' });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const response = await page.goto('http://localhost:5173', {
    waitUntil: 'networkidle',
  });
  assert.equal(response?.status(), 200);
  await page.getByRole('heading', { name: 'Odyssey operations' }).waitFor();
  await page.getByRole('status').filter({ hasText: 'API: Ready' }).waitFor();
  assert.deepEqual(pageErrors, [], 'Panel must not raise browser errors');
  console.log(
    'PASS Chromium panel render, generated-client API request, and Worker PostgreSQL readiness',
  );
} finally {
  await browser.close();
}
