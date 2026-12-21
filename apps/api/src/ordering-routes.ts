import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import {
  restaurantSchema,
  settingsSchema,
  updateSettingsSchema,
  menuItemSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  customerSchema,
  createCustomerSchema,
  quoteInputSchema,
  quoteSchema,
  submitOrderSchema,
  orderSchema,
  orderDetailSchema,
  orderActionSchema,
} from '@odyssey/domain';
import type { ApiEnvironment } from './app';

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

const errors = {
  400: {
    description: 'Malformed request.',
    content: { 'application/json': { schema: errorSchema } },
  },
  401: {
    description: 'Missing or invalid bearer token.',
    content: { 'application/json': { schema: errorSchema } },
  },
  404: {
    description: 'Resource not found in this restaurant.',
    content: { 'application/json': { schema: errorSchema } },
  },
  409: {
    description:
      'Stale state, changed quote or retry conflict. Refresh and review.',
    content: { 'application/json': { schema: errorSchema } },
  },
  422: {
    description: 'Business rule rejection.',
    content: { 'application/json': { schema: errorSchema } },
  },
  500: {
    description: 'Unexpected server failure.',
    content: { 'application/json': { schema: errorSchema } },
  },
  503: {
    description: 'Service unavailable.',
    content: { 'application/json': { schema: errorSchema } },
  },
} as const;
const security = [{ bearerAuth: [] }];
const idParams = z.object({ id: z.uuid() });

export function registerOrderingRoutes(api: OpenAPIHono<ApiEnvironment>) {
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/restaurant',
      operationId: 'getRestaurant',
      tags: ['Restaurant'],
      security,
      responses: {
        200: {
          description: 'Authenticated restaurant.',
          content: { 'application/json': { schema: restaurantSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c.get('ordering').getRestaurant(c.get('restaurantScope')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/settings',
      operationId: 'getSettings',
      tags: ['Settings'],
      security,
      responses: {
        200: {
          description: 'Ordering settings and observed version.',
          content: { 'application/json': { schema: settingsSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c.get('ordering').getSettings(c.get('restaurantScope')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'patch',
      path: '/api/settings',
      operationId: 'updateSettings',
      tags: ['Settings'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: updateSettingsSchema } },
        },
      },
      responses: {
        200: {
          description: 'Settings saved atomically.',
          content: { 'application/json': { schema: settingsSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .updateSettings(c.get('restaurantScope'), c.req.valid('json')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/menu',
      operationId: 'listMenuItems',
      tags: ['Menu'],
      security,
      responses: {
        200: {
          description: 'Restaurant menu.',
          content: { 'application/json': { schema: z.array(menuItemSchema) } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c.get('ordering').listMenuItems(c.get('restaurantScope')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/menu',
      operationId: 'createMenuItem',
      tags: ['Menu'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: createMenuItemSchema } },
        },
      },
      responses: {
        201: {
          description: 'Menu item created.',
          content: { 'application/json': { schema: menuItemSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .createMenuItem(c.get('restaurantScope'), c.req.valid('json')),
        201,
      ),
  );
  api.openapi(
    createRoute({
      method: 'patch',
      path: '/api/menu/{id}',
      operationId: 'updateMenuItem',
      tags: ['Menu'],
      security,
      request: {
        params: idParams,
        body: {
          required: true,
          content: { 'application/json': { schema: updateMenuItemSchema } },
        },
      },
      responses: {
        200: {
          description: 'Menu item updated.',
          content: { 'application/json': { schema: menuItemSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .updateMenuItem(
            c.get('restaurantScope'),
            c.req.valid('param').id,
            c.req.valid('json'),
          ),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/customers',
      operationId: 'listCustomers',
      tags: ['Customers'],
      security,
      responses: {
        200: {
          description: 'Restaurant customers.',
          content: { 'application/json': { schema: z.array(customerSchema) } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c.get('ordering').listCustomers(c.get('restaurantScope')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/customers',
      operationId: 'createCustomer',
      tags: ['Customers'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: createCustomerSchema } },
        },
      },
      responses: {
        201: {
          description: 'Customer created.',
          content: { 'application/json': { schema: customerSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .createCustomer(c.get('restaurantScope'), c.req.valid('json')),
        201,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/customers/{id}',
      operationId: 'getCustomer',
      tags: ['Customers'],
      security,
      request: { params: idParams },
      responses: {
        200: {
          description: 'Customer in this restaurant.',
          content: { 'application/json': { schema: customerSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .getCustomer(c.get('restaurantScope'), c.req.valid('param').id),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/quotes',
      operationId: 'createQuote',
      tags: ['Orders'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: quoteInputSchema } },
        },
      },
      responses: {
        201: {
          description:
            'Server-priced quote; submission revalidates current rules.',
          content: { 'application/json': { schema: quoteSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .createQuote(c.get('restaurantScope'), c.req.valid('json')),
        201,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/orders',
      operationId: 'listOrders',
      tags: ['Orders'],
      security,
      responses: {
        200: {
          description: 'Restaurant order history and immutable snapshots.',
          content: { 'application/json': { schema: z.array(orderSchema) } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(await c.get('ordering').listOrders(c.get('restaurantScope')), 200),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/orders',
      operationId: 'submitOrder',
      tags: ['Orders'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: submitOrderSchema } },
        },
      },
      responses: {
        201: {
          description:
            'Created order, or original order for an identical retry.',
          content: { 'application/json': { schema: orderDetailSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .submitOrder(c.get('restaurantScope'), c.req.valid('json')),
        201,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/orders/{id}',
      operationId: 'getOrder',
      tags: ['Orders'],
      security,
      request: { params: idParams },
      responses: {
        200: {
          description: 'Order snapshots and lifecycle history.',
          content: { 'application/json': { schema: orderDetailSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .getOrder(c.get('restaurantScope'), c.req.valid('param').id),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/orders/{id}/actions',
      operationId: 'actOnOrder',
      tags: ['Orders'],
      security,
      request: {
        params: idParams,
        body: {
          required: true,
          content: { 'application/json': { schema: orderActionSchema } },
        },
      },
      responses: {
        200: {
          description: 'Lifecycle action applied with version protection.',
          content: { 'application/json': { schema: orderDetailSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('ordering')
          .actOnOrder(
            c.get('restaurantScope'),
            c.req.valid('param').id,
            c.req.valid('json'),
          ),
        200,
      ),
  );
}
