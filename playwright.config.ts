import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './scripts/browser-setup.ts',
  workers: 1,
  retries: 0,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command:
        'pnpm --filter @odyssey/api exec wrangler dev --env smoke --port 8788',
      url: 'http://127.0.0.1:8788/health',
      timeout: 60000,
      reuseExistingServer: false,
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
    {
      command:
        'pnpm --filter @odyssey/web exec vite --host 127.0.0.1 --port 5174 --strictPort --bypass-lock',
      url: 'http://127.0.0.1:5174',
      timeout: 60000,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: 'http://127.0.0.1:8788' },
    },
  ],
});
