import { defineConfig } from 'drizzle-kit';

process.loadEnvFile('../../.env');
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    'DATABASE_URL is required. Load the root .env before migrations.',
  );
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migrations',
  dbCredentials: { url: connectionString },
  strict: true,
});
