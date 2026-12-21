import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { createDatabase } from '@odyssey/db';

export const app = new OpenAPIHono<{ Bindings: { DATABASE_URL?: string } }>();

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  operationId: 'getHealth',
  tags: ['System'],
  responses: {
    200: {
      description:
        'The API process is responding. This does not check database connectivity.',
      content: {
        'application/json': {
          schema: z
            .object({ status: z.literal('ok') })
            .openapi('HealthResponse'),
        },
      },
    },
  },
});

app.openapi(healthRoute, (context) =>
  context.json({ status: 'ok' } as const, 200),
);

const databaseHealthRoute = createRoute({
  method: 'get',
  path: '/health/database',
  operationId: 'getDatabaseHealth',
  tags: ['System'],
  responses: {
    200: {
      description: 'Database responds to a bounded readiness query.',
      content: {
        'application/json': { schema: z.object({ status: z.literal('ok') }) },
      },
    },
    503: {
      description: 'Database is unavailable or not configured.',
      content: {
        'application/json': {
          schema: z.object({ status: z.literal('unavailable') }),
        },
      },
    },
  },
});

app.openapi(databaseHealthRoute, async (context) => {
  const connectionString = context.env?.DATABASE_URL;
  if (!connectionString)
    return context.json({ status: 'unavailable' } as const, 503);

  try {
    const { pool } = createDatabase(connectionString);
    try {
      // node-postgres supports a per-query timeout; @types/pg omits this property.
      const query = { text: 'SELECT 1', query_timeout: 2000 };
      await pool.query(query);
    } finally {
      await pool.end();
    }
    return context.json({ status: 'ok' } as const, 200);
  } catch {
    return context.json({ status: 'unavailable' } as const, 503);
  }
});

export const openApiConfig = {
  openapi: '3.1.0',
  info: { title: 'Odyssey API', version: '0.0.0' },
};

app.doc31('/openapi.json', openApiConfig);
