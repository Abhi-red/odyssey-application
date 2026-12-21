import { defineConfig } from 'orval';

export default defineConfig({
  odyssey: {
    input: './openapi.json',
    output: {
      target: './src/generated/odyssey.ts',
      client: 'fetch',
      httpClient: 'fetch',
      override: { useDates: false },
    },
  },
});
