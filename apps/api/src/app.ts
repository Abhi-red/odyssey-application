import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { HTTPException } from 'hono/http-exception';
import { createDatabase, type DatabasePool } from '@odyssey/db';
import {
  createOrderingService,
  DomainError,
  type Clock,
} from '@odyssey/domain';
import { registerOrderingRoutes } from './ordering-routes';

export type ApiEnvironment = {
  Bindings: { DATABASE_URL?: string };
  Variables: {
    ordering: ReturnType<typeof createOrderingService>;
    restaurantScope: { restaurantId: string };
  };
};

export function createApp(
  options: { pool?: DatabasePool; clock?: Clock } = {},
) {
  const api = new OpenAPIHono<ApiEnvironment>({
    defaultHook: (result, context) => {
      if (!result.success)
        return context.json(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid request',
              details: { issues: result.error.issues },
            },
          },
          400,
        );
    },
  });
  api.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    description: 'Demo token mapped server-side to exactly one restaurant.',
  });
  api.onError((error, context) => {
    if (error instanceof HTTPException)
      return context.json(
        {
          error: {
            code: 'INVALID_REQUEST',
            message:
              error.status === 400
                ? 'Malformed request body.'
                : 'Request rejected.',
          },
        },
        error.status,
      );
    if (error instanceof DomainError)
      return context.json(
        {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details === undefined ? {} : { details: error.details }),
          },
        },
        error.status as 400 | 401 | 403 | 404 | 409 | 422,
      );
    console.error('Unhandled API error', error.name);
    return context.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'The request could not be completed.',
        },
      },
      500,
    );
  });
  api.use('/api/*', async (context, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(
      context.req.header('Authorization') ?? '',
    );
    if (!match?.[1])
      return context.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'A valid restaurant bearer token is required.',
          },
        },
        401,
      );
    const connectionString = context.env?.DATABASE_URL;
    if (!options.pool && !connectionString)
      return context.json(
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Database is not configured.',
          },
        },
        503,
      );
    const pool = options.pool ?? createDatabase(connectionString!).pool;
    try {
      const ordering = createOrderingService({
        pool,
        ...(options.clock ? { clock: options.clock } : {}),
      });
      context.set('restaurantScope', await ordering.authenticate(match[1]));
      context.set('ordering', ordering);
      await next();
    } finally {
      if (!options.pool) await pool.end();
    }
  });
  api.openapi(
    createRoute({
      method: 'get',
      path: '/health',
      operationId: 'getHealth',
      tags: ['System'],
      responses: {
        200: {
          description: 'API process readiness.',
          content: {
            'application/json': {
              schema: z.object({ status: z.literal('ok') }),
            },
          },
        },
      },
    }),
    (context) => context.json({ status: 'ok' } as const, 200),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/health/database',
      operationId: 'getDatabaseHealth',
      tags: ['System'],
      responses: {
        200: {
          description: 'Database readiness.',
          content: {
            'application/json': {
              schema: z.object({ status: z.literal('ok') }),
            },
          },
        },
        503: {
          description: 'Database unavailable.',
          content: {
            'application/json': {
              schema: z.object({ status: z.literal('unavailable') }),
            },
          },
        },
      },
    }),
    async (context) => {
      const connectionString = context.env?.DATABASE_URL;
      if (!options.pool && !connectionString)
        return context.json({ status: 'unavailable' } as const, 503);
      const pool = options.pool ?? createDatabase(connectionString!).pool;
      try {
        const query = { text: 'SELECT 1', query_timeout: 2000 };
        await pool.query(query);
        return context.json({ status: 'ok' } as const, 200);
      } catch {
        return context.json({ status: 'unavailable' } as const, 503);
      } finally {
        if (!options.pool) await pool.end();
      }
    },
  );
  registerOrderingRoutes(api);
  api.doc31('/openapi.json', openApiConfig);
  api.notFound((context) =>
    context.json(
      { error: { code: 'NOT_FOUND', message: 'Route not found.' } },
      404,
    ),
  );
  return api;
}

export const openApiConfig = {
  openapi: '3.1.0',
  info: {
    title: 'Odyssey API',
    version: '0.1.0',
    description:
      'Restaurant-scoped configurable ordering. Monetary values are integer cents.',
  },
};
export const app = createApp();
