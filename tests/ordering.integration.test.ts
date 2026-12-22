import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'vitest';
import { migrateDatabase, seedDatabase } from '../packages/db/src/setup.js';
import { createOrderingService } from '../packages/domain/src/index.js';
import { FixedClock, orderingDatabase } from './helpers/ordering-database.js';
import { createApp } from '../apps/api/src/app.js';

const { pool } = orderingDatabase();
const clock = new FixedClock('2026-12-21T12:00:00Z');
const service = createOrderingService({ pool, clock });
type Scope = Awaited<ReturnType<typeof service.authenticate>>;
let scope: Scope;
let other: Scope;
let itemId: string;
let customerId: string;
const hours = {
  mon: { open: '00:00', close: '23:59' },
  tue: { open: '00:00', close: '23:59' },
  wed: { open: '00:00', close: '23:59' },
  thu: { open: '00:00', close: '23:59' },
  fri: { open: '00:00', close: '23:59' },
  sat: { open: '00:00', close: '23:59' },
  sun: { open: '00:00', close: '23:59' },
};

async function patch(patch: unknown) {
  const current = await service.getSettings(scope);
  return service.updateSettings(scope, {
    expectedVersion: current.version,
    patch,
  });
}

function quote(fulfillment: 'pickup' | 'delivery' = 'pickup', quantity = 2) {
  return service.createQuote(scope, {
    customerId,
    fulfillment,
    items: [{ menuItemId: itemId, quantity }],
  });
}

async function order(key = crypto.randomUUID()) {
  const proposal = await quote();
  return service.submitOrder(scope, {
    quoteId: proposal.id,
    idempotencyKey: key,
  });
}

async function code(result: Promise<unknown>, expected: string) {
  await expect(result).rejects.toMatchObject({ code: expected });
}

beforeAll(async () => {
  await migrateDatabase(pool);
});
beforeEach(async () => {
  // Only the guarded dedicated test DB is touched; fixtures use real commits.
  await pool.query(
    'TRUNCATE order_history, orders, quotes, customers, menu_items, restaurants CASCADE',
  );
  await seedDatabase(pool);
  clock.set('2026-12-21T12:00:00Z');
  scope = await service.authenticate('demo-restaurant-one');
  other = await service.authenticate('demo-restaurant-two');
  await patch({
    acceptingOrders: true,
    pickupEnabled: true,
    deliveryEnabled: true,
    timezone: 'UTC',
    openingHours: hours,
    preparationTimeMinutes: 0,
    pickupMinimumSubtotalCents: 0,
    deliveryMinimumSubtotalCents: 0,
    deliveryFeeCents: 350,
    autoAccept: false,
  });
  const item = await service.createMenuItem(scope, {
    name: 'Independent test soup',
    priceCents: 1234,
    available: true,
  });
  itemId = item.id;
  customerId = (await service.listCustomers(scope))[0]!.id;
});
afterAll(async () => {
  await pool.end();
});

describe('configurable ordering and persisted invariants', () => {
  test('integer cent totals, independent fulfillment switches and fees', async () => {
    expect(await quote()).toMatchObject({
      subtotalCents: 2468,
      deliveryFeeCents: 0,
      totalCents: 2468,
    });
    expect(await quote('delivery')).toMatchObject({
      subtotalCents: 2468,
      deliveryFeeCents: 350,
      totalCents: 2818,
    });
    await patch({ pickupEnabled: false });
    await code(quote(), 'INELIGIBLE_ORDER');
    await expect(quote('delivery')).resolves.toMatchObject({
      totalCents: 2818,
    });
    await patch({ pickupEnabled: true, deliveryEnabled: false });
    await code(quote('delivery'), 'INELIGIBLE_ORDER');
    await expect(quote()).resolves.toMatchObject({ totalCents: 2468 });
  });

  test('separate minimums apply to subtotal excluding fee, including exact threshold', async () => {
    await patch({
      pickupMinimumSubtotalCents: 2468,
      deliveryMinimumSubtotalCents: 2469,
    });
    await expect(quote()).resolves.toMatchObject({ subtotalCents: 2468 });
    await code(quote('delivery'), 'INELIGIBLE_ORDER');
    await patch({
      pickupMinimumSubtotalCents: 2469,
      deliveryMinimumSubtotalCents: 2468,
    });
    await code(quote(), 'INELIGIBLE_ORDER');
    await expect(quote('delivery')).resolves.toMatchObject({
      subtotalCents: 2468,
    });
  });

  test('disabled ordering prevents creation while existing pending orders remain manageable', async () => {
    const existing = await order();
    const pending = await quote();
    await patch({ acceptingOrders: false });
    await code(quote(), 'INELIGIBLE_ORDER');
    await code(
      service.submitOrder(scope, {
        quoteId: pending.id,
        idempotencyKey: 'disabled',
      }),
      'INELIGIBLE_ORDER',
    );
    await service.actOnOrder(scope, existing.id, {
      expectedVersion: existing.version,
      action: 'cancel',
    });
    expect(await service.getOrder(scope, existing.id)).toMatchObject({
      status: 'cancelled',
    });
  });

  test('autoAccept determines initial state', async () => {
    expect(await order()).toMatchObject({ status: 'pending' });
    await patch({ autoAccept: true });
    expect(await order()).toMatchObject({ status: 'accepted' });
  });

  test('customers and menu writes persist, validate inputs and remain scoped', async () => {
    const created = await service.createCustomer(scope, {
      name: 'New customer',
      email: 'independent@example.test',
    });
    expect(await service.getCustomer(scope, created.id)).toEqual(created);
    expect(await service.listCustomers(scope)).toContainEqual(created);
    expect(
      (await service.listCustomers(other)).some(
        (entry) => entry.id === created.id,
      ),
    ).toBe(false);
    await code(
      service.createCustomer(scope, { name: 'Invalid', email: 'invalid' }),
      'VALIDATION_ERROR',
    );
    const beforeMenu = await service.listMenuItems(scope);
    await code(
      service.createMenuItem(scope, { name: 'Bad price', priceCents: 1.5 }),
      'VALIDATION_ERROR',
    );
    await code(
      service.createMenuItem(scope, {
        name: 'Bad scope',
        priceCents: 100,
        restaurantId: other.restaurantId,
      }),
      'VALIDATION_ERROR',
    );
    expect(await service.listMenuItems(scope)).toEqual(beforeMenu);
    const item = beforeMenu.find((entry) => entry.id === itemId)!;
    const changed = await service.updateMenuItem(scope, itemId, {
      expectedVersion: item.version,
      patch: { priceCents: 1400 },
    });
    expect(changed).toMatchObject({
      priceCents: 1400,
      version: item.version + 1,
    });
    await code(
      service.updateMenuItem(scope, itemId, {
        expectedVersion: item.version,
        patch: { priceCents: 1 },
      }),
      'VERSION_CONFLICT',
    );
    expect(
      (await service.listMenuItems(scope)).find((entry) => entry.id === itemId),
    ).toEqual(changed);
    const proposal = await service.createQuote(scope, {
      customerId: created.id,
      fulfillment: 'pickup',
      items: [{ menuItemId: itemId, quantity: 1 }],
    });
    expect(proposal).toMatchObject({
      customerId: created.id,
      subtotalCents: 1400,
    });
  });

  test.each([0, -1, 1.5, 2147483648])(
    'quantity %s is rejected without creating an order',
    async (quantity) => {
      const before = await service.listOrders(scope);
      await code(quote('pickup', quantity), 'VALIDATION_ERROR');
      expect(await service.listOrders(scope)).toEqual(before);
    },
  );

  test('unavailable menu items cannot be quoted', async () => {
    const item = (await service.listMenuItems(scope)).find(
      (entry) => entry.id === itemId,
    )!;
    await service.updateMenuItem(scope, itemId, {
      expectedVersion: item.version,
      patch: { available: false },
    });
    await code(quote(), 'INELIGIBLE_ORDER');
  });

  test('invalid settings patches preserve the entire previous valid configuration', async () => {
    const before = await service.getSettings(scope);
    for (const bad of [
      { deliveryFeeCents: -1 },
      { deliveryFeeCents: -1, pickupEnabled: false },
      { preparationTimeMinutes: 1.5 },
      { timezone: 'Invalid/Nowhere' },
      { openingHours: { ...hours, mon: { open: '10:00', close: '10:00' } } },
    ]) {
      await code(
        service.updateSettings(scope, {
          expectedVersion: before.version,
          patch: bad,
        }),
        'VALIDATION_ERROR',
      );
      expect(await service.getSettings(scope)).toEqual(before);
    }
  });

  test('fulfillment uses preparation time and half-open opening boundaries', async () => {
    await patch({
      openingHours: { ...hours, mon: { open: '12:30', close: '13:00' } },
      preparationTimeMinutes: 30,
    });
    expect(await quote()).toMatchObject({
      fulfillmentAt: '2026-12-21T12:30:00.000Z',
    });
    clock.set('2026-12-21T12:29:00Z');
    await expect(quote()).resolves.toBeDefined();
    clock.set('2026-12-21T12:30:00Z');
    await code(quote(), 'INELIGIBLE_ORDER');
    await patch({ preparationTimeMinutes: 0 });
    clock.set('2026-12-21T12:29:59Z');
    await code(quote(), 'INELIGIBLE_ORDER');
  });

  test('timezone and previous-day overnight hours determine eligibility', async () => {
    await patch({
      openingHours: { ...hours, mon: { open: '14:00', close: '15:00' } },
      timezone: 'Europe/Helsinki',
    });
    await expect(quote()).resolves.toBeDefined(); // 12:00 UTC = 14:00 Helsinki.
    await patch({ timezone: 'UTC' });
    await code(quote(), 'INELIGIBLE_ORDER');
    await patch({
      openingHours: {
        ...hours,
        mon: { open: '22:00', close: '02:00' },
        tue: null,
      },
    });
    clock.set('2026-12-22T01:59:59Z');
    await expect(quote()).resolves.toBeDefined();
    clock.set('2026-12-22T02:00:00Z');
    await code(quote(), 'INELIGIBLE_ORDER');
  });

  test('DST repeated local hour maps both actual instants into the opening window', async () => {
    await patch({
      timezone: 'America/New_York',
      openingHours: { ...hours, sun: { open: '01:00', close: '02:00' } },
    });
    clock.set('2026-11-01T05:30:00Z');
    await expect(quote()).resolves.toBeDefined();
    clock.set('2026-11-01T06:30:00Z');
    await expect(quote()).resolves.toBeDefined();
    clock.set('2026-11-01T07:00:00Z');
    await code(quote(), 'INELIGIBLE_ORDER');
  });

  test('changed menu prices and delivery fees require review with no order effect', async () => {
    const old = await quote('delivery');
    const before = await service.listOrders(scope);
    await patch({ deliveryFeeCents: 351 });
    await expect(
      service.submitOrder(scope, {
        quoteId: old.id,
        idempotencyKey: 'changed-fee',
      }),
    ).rejects.toMatchObject({
      code: 'QUOTE_CHANGED',
      details: { requiresReview: true },
    });
    expect(await service.listOrders(scope)).toEqual(before);
    const fresh = await quote();
    const item = (await service.listMenuItems(scope)).find(
      (entry) => entry.id === itemId,
    )!;
    await service.updateMenuItem(scope, itemId, {
      expectedVersion: item.version,
      patch: { priceCents: 1300 },
    });
    await code(
      service.submitOrder(scope, {
        quoteId: fresh.id,
        idempotencyKey: 'changed-price',
      }),
      'QUOTE_CHANGED',
    );
    expect(await service.listOrders(scope)).toEqual(before);
    expect(await order()).toMatchObject({ totalCents: 2600 });
  });

  test.each([
    { deliveryEnabled: false },
    { acceptingOrders: false },
    { deliveryMinimumSubtotalCents: 9999 },
    { openingHours: { ...hours, mon: null } },
    { preparationTimeMinutes: 720, openingHours: { ...hours, tue: null } },
  ])('submission revalidates current eligibility %j', async (change) => {
    const old = await quote('delivery');
    const before = await service.listOrders(scope);
    await patch(change);
    await code(
      service.submitOrder(scope, {
        quoteId: old.id,
        idempotencyKey: 'stale-eligibility',
      }),
      'INELIGIBLE_ORDER',
    );
    expect(await service.listOrders(scope)).toEqual(before);
  });

  test('submission revalidates availability and persisted historical snapshots survive edits', async () => {
    const old = await quote();
    const committed = await service.submitOrder(scope, {
      quoteId: old.id,
      idempotencyKey: 'snapshot',
    });
    const before = await service.getOrder(scope, committed.id);
    const stale = await quote();
    const item = (await service.listMenuItems(scope)).find(
      (entry) => entry.id === itemId,
    )!;
    await service.updateMenuItem(scope, itemId, {
      expectedVersion: item.version,
      patch: { name: 'Renamed', priceCents: 9999, available: false },
    });
    await patch({ deliveryFeeCents: 777 });
    await code(
      service.submitOrder(scope, {
        quoteId: stale.id,
        idempotencyKey: 'unavailable',
      }),
      'INELIGIBLE_ORDER',
    );
    expect(await service.getOrder(scope, committed.id)).toEqual(before);
    expect(before.items).toEqual([
      expect.objectContaining({
        name: 'Independent test soup',
        unitPriceCents: 1234,
        quantity: 2,
        lineTotalCents: 2468,
      }),
    ]);
  });

  test('sequential/concurrent retries produce one order and creation history; changed quote conflicts', async () => {
    const old = await quote();
    const before = (await service.listOrders(scope)).length;
    const payload = { quoteId: old.id, idempotencyKey: 'same-request' };
    const results = await Promise.all(
      Array.from({ length: 4 }, () => service.submitOrder(scope, payload)),
    );
    expect(new Set(results.map((result) => result.id)).size).toBe(1);
    expect((await service.listOrders(scope)).length).toBe(before + 1);
    const result = results[0]!;
    expect((await service.getOrder(scope, result.id)).history).toHaveLength(1);
    await patch({ acceptingOrders: false });
    expect((await service.submitOrder(scope, payload)).id).toBe(result.id);
    await patch({ acceptingOrders: true });
    const another = await quote();
    await code(
      service.submitOrder(scope, { ...payload, quoteId: another.id }),
      'IDEMPOTENCY_CONFLICT',
    );
    expect((await service.getOrder(scope, result.id)).history).toHaveLength(1);
  });

  test('valid lifecycle writes coherent history; invalid and terminal actions do not', async () => {
    let current = await order();
    const actions = [
      'accept',
      'start_preparing',
      'mark_ready',
      'complete',
    ] as const;
    const states = ['accepted', 'preparing', 'ready', 'completed'];
    for (let index = 0; index < actions.length; index++) {
      await service.actOnOrder(scope, current.id, {
        expectedVersion: current.version,
        action: actions[index]!,
      });
      const next = await service.getOrder(scope, current.id);
      expect(next.status).toBe(states[index]);
      expect(next.version).toBe(current.version + 1);
      expect(next.history).toHaveLength(index + 2);
      current = next;
    }
    const before = await service.getOrder(scope, current.id);
    await code(
      service.actOnOrder(scope, current.id, {
        expectedVersion: current.version,
        action: 'cancel',
      }),
      'INVALID_TRANSITION',
    );
    expect(await service.getOrder(scope, current.id)).toEqual(before);
    const pending = await order();
    await code(
      service.actOnOrder(scope, pending.id, {
        expectedVersion: pending.version,
        action: 'complete',
      }),
      'INVALID_TRANSITION',
    );
    expect((await service.getOrder(scope, pending.id)).history).toHaveLength(1);
    await service.actOnOrder(scope, pending.id, {
      expectedVersion: pending.version,
      action: 'reject',
    });
    expect(await service.getOrder(scope, pending.id)).toMatchObject({
      status: 'rejected',
      history: expect.any(Array),
    });
  });

  test('restaurant scope isolates nested identifiers, reads and writes', async () => {
    await code(service.authenticate('unknown-token'), 'UNAUTHORIZED');
    const foreignItem = (await service.listMenuItems(other))[0]!;
    const foreignCustomer = (await service.listCustomers(other))[0]!;
    await code(
      service.createQuote(scope, {
        customerId,
        fulfillment: 'pickup',
        items: [{ menuItemId: foreignItem.id, quantity: 1 }],
      }),
      'NOT_FOUND',
    );
    await code(
      service.createQuote(scope, {
        customerId: foreignCustomer.id,
        fulfillment: 'pickup',
        items: [{ menuItemId: itemId, quantity: 1 }],
      }),
      'NOT_FOUND',
    );
    await code(service.getCustomer(scope, foreignCustomer.id), 'NOT_FOUND');
    await code(
      service.updateMenuItem(scope, foreignItem.id, {
        expectedVersion: foreignItem.version,
        patch: { priceCents: 1 },
      }),
      'NOT_FOUND',
    );
    const localQuote = await quote();
    await code(
      service.submitOrder(other, {
        quoteId: localQuote.id,
        idempotencyKey: 'foreign',
      }),
      'NOT_FOUND',
    );
    const local = await order();
    const before = await service.getOrder(scope, local.id);
    await code(service.getOrder(other, local.id), 'NOT_FOUND');
    await code(
      service.actOnOrder(other, local.id, {
        expectedVersion: local.version,
        action: 'cancel',
      }),
      'NOT_FOUND',
    );
    expect(await service.getOrder(scope, local.id)).toEqual(before);
  });

  test('HTTP protects every route and rejects foreign and model-supplied restaurant IDs', async () => {
    const app = createApp({ pool, clock });
    const local = await order();
    const foreignItem = (await service.listMenuItems(other))[0]!;
    const foreignCustomer = (await service.listCustomers(other))[0]!;
    const before = await service.getOrder(scope, local.id);
    const routes = [
      ['GET', '/api/restaurant'],
      ['GET', '/api/settings'],
      ['PATCH', '/api/settings'],
      ['GET', '/api/menu'],
      ['POST', '/api/menu'],
      ['PATCH', `/api/menu/${itemId}`],
      ['GET', '/api/customers'],
      ['POST', '/api/customers'],
      ['GET', `/api/customers/${customerId}`],
      ['POST', '/api/quotes'],
      ['GET', '/api/orders'],
      ['POST', '/api/orders'],
      ['GET', `/api/orders/${local.id}`],
      ['POST', `/api/orders/${local.id}/actions`],
    ];
    for (const [method, path] of routes) {
      for (const authorization of ['', 'Bearer invalid-token']) {
        const response = await app.request(path!, {
          method: method!,
          headers: { authorization },
        });
        expect(
          response.status,
          `${method} ${path} must authenticate before revealing data`,
        ).toBe(401);
      }
    }
    const request = (
      path: string,
      method = 'GET',
      body?: unknown,
      token = 'demo-restaurant-one',
    ) =>
      app.request(path, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    expect(
      (
        await request(
          `/api/orders/${local.id}`,
          'GET',
          undefined,
          'demo-restaurant-two',
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await request(
          `/api/orders/${local.id}/actions`,
          'POST',
          { expectedVersion: local.version, action: 'cancel' },
          'demo-restaurant-two',
        )
      ).status,
    ).toBe(404);
    expect((await request(`/api/customers/${foreignCustomer.id}`)).status).toBe(
      404,
    );
    expect(
      (
        await request(`/api/menu/${foreignItem.id}`, 'PATCH', {
          expectedVersion: foreignItem.version,
          patch: { priceCents: 1 },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request('/api/quotes', 'POST', {
          customerId: foreignCustomer.id,
          fulfillment: 'pickup',
          items: [{ menuItemId: itemId, quantity: 1 }],
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request('/api/quotes', 'POST', {
          customerId,
          fulfillment: 'pickup',
          items: [{ menuItemId: foreignItem.id, quantity: 1 }],
        })
      ).status,
    ).toBe(404);
    const settings = await service.getSettings(scope);
    expect(
      (
        await request('/api/settings', 'PATCH', {
          expectedVersion: settings.version,
          patch: { deliveryFeeCents: 1 },
          restaurantId: other.restaurantId,
        })
      ).status,
    ).toBe(400);
    expect(
      (await request('/api/orders', 'POST', { status: 'completed' })).status,
    ).toBe(400);
    expect(await service.getSettings(scope)).toEqual(settings);
    expect(await service.getOrder(scope, local.id)).toEqual(before);
    const response = await request('/api/orders');
    expect(response.status).toBe(200);
    const listed: { restaurantId: string }[] = await response.json();
    expect(
      listed.every((entry) => entry.restaurantId === scope.restaurantId),
    ).toBe(true);
  });

  test('delivery fee snapshots survive later edits and both restaurants may reuse a retry key', async () => {
    const delivery = await quote('delivery');
    const created = await service.submitOrder(scope, {
      quoteId: delivery.id,
      idempotencyKey: 'shared-key',
    });
    await patch({ deliveryFeeCents: 999 });
    expect(await service.getOrder(scope, created.id)).toMatchObject({
      deliveryFeeCents: 350,
      totalCents: 2818,
    });
    const otherSettings = await service.getSettings(other);
    await service.updateSettings(other, {
      expectedVersion: otherSettings.version,
      patch: {
        acceptingOrders: true,
        pickupEnabled: true,
        timezone: 'UTC',
        openingHours: hours,
        preparationTimeMinutes: 0,
        pickupMinimumSubtotalCents: 0,
      },
    });
    const otherMenu = await service.createMenuItem(other, {
      name: 'Other soup',
      available: true,
      priceCents: 500,
    });
    const otherQuote = await service.createQuote(other, {
      customerId: (await service.listCustomers(other))[0]!.id,
      fulfillment: 'pickup',
      items: [{ menuItemId: otherMenu.id, quantity: 1 }],
    });
    const otherOrder = await service.submitOrder(other, {
      quoteId: otherQuote.id,
      idempotencyKey: 'shared-key',
    });
    expect(otherOrder.id).not.toBe(created.id);
    expect(otherOrder.restaurantId).toBe(other.restaurantId);
  });

  test.each([0, 1, 2, 3])(
    'cancellation is valid from lifecycle stage %s and terminal replay has no effect',
    async (stage) => {
      let current = await order();
      const actions = ['accept', 'start_preparing', 'mark_ready'] as const;
      for (const action of actions.slice(0, stage)) {
        await service.actOnOrder(scope, current.id, {
          expectedVersion: current.version,
          action,
        });
        current = await service.getOrder(scope, current.id);
      }
      await service.actOnOrder(scope, current.id, {
        expectedVersion: current.version,
        action: 'cancel',
      });
      const terminal = await service.getOrder(scope, current.id);
      expect(terminal.status).toBe('cancelled');
      expect(terminal.history).toHaveLength(stage + 2);
      await code(
        service.actOnOrder(scope, current.id, {
          expectedVersion: terminal.version,
          action: 'cancel',
        }),
        'INVALID_TRANSITION',
      );
      expect(await service.getOrder(scope, current.id)).toEqual(terminal);
    },
  );

  test('DST spring-forward preparation uses elapsed time, skipping the nonexistent hour', async () => {
    await patch({
      timezone: 'America/New_York',
      preparationTimeMinutes: 30,
      openingHours: { ...hours, sun: { open: '03:00', close: '04:00' } },
    });
    clock.set('2026-03-08T06:45:00Z'); // 01:45 EST + 30 minutes = 03:15 EDT.
    expect(await quote()).toMatchObject({
      fulfillmentAt: '2026-03-08T07:15:00.000Z',
    });
  });

  test('HTTP quote, submission, retry and lifecycle action preserve snapshots and history', async () => {
    const app = createApp({ pool, clock });
    const request = (path: string, body?: unknown, method = 'POST') =>
      app.request(path, {
        method,
        headers: {
          authorization: 'Bearer demo-restaurant-one',
          'content-type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const quoted = await request('/api/quotes', {
      customerId,
      fulfillment: 'delivery',
      items: [{ menuItemId: itemId, quantity: 2 }],
    });
    expect(quoted.status).toBe(201);
    const proposal: { id: string; totalCents: number } = await quoted.json();
    expect(proposal.totalCents).toBe(2818);
    const payload = { quoteId: proposal.id, idempotencyKey: 'http-roundtrip' };
    const submitted = await request('/api/orders', payload);
    expect(submitted.status).toBe(201);
    const created: {
      id: string;
      version: number;
      status: string;
      totalCents: number;
      history: unknown[];
    } = await submitted.json();
    expect(created).toMatchObject({
      status: 'pending',
      totalCents: 2818,
      history: [expect.objectContaining({ action: 'created', version: 1 })],
    });
    const retry = await request('/api/orders', payload);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual(created);
    const accepted = await request(`/api/orders/${created.id}/actions`, {
      expectedVersion: created.version,
      action: 'accept',
    });
    expect(accepted.status).toBe(200);
    const transitioned: { version: number; history: unknown[] } =
      await accepted.json();
    expect(transitioned).toMatchObject({
      status: 'accepted',
      version: created.version + 1,
    });
    expect(transitioned.history).toHaveLength(2);
    const stale = await request(`/api/orders/${created.id}/actions`, {
      expectedVersion: created.version,
      action: 'cancel',
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: {
        code: 'VERSION_CONFLICT',
        details: {
          currentVersion: transitioned.version,
          action: expect.any(String),
        },
      },
    });
    const read = await request(`/api/orders/${created.id}`, undefined, 'GET');
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual(transitioned);
    const persisted = await service.getOrder(scope, created.id);
    expect(persisted).toMatchObject({
      subtotalCents: 2468,
      deliveryFeeCents: 350,
      totalCents: 2818,
    });
    expect(persisted.items).toEqual([
      expect.objectContaining({
        name: 'Independent test soup',
        unitPriceCents: 1234,
        lineTotalCents: 2468,
      }),
    ]);
    expect(
      persisted.history.map((entry) => ({
        action: entry.action,
        from: entry.fromStatus,
        to: entry.toStatus,
        version: entry.version,
      })),
    ).toEqual([
      { action: 'created', from: null, to: 'pending', version: 1 },
      { action: 'accept', from: 'pending', to: 'accepted', version: 2 },
    ]);
  });

  test('HTTP malformed JSON and stale settings return actionable errors without side effects', async () => {
    const app = createApp({ pool, clock });
    const before = await service.getSettings(scope);
    const headers = {
      authorization: 'Bearer demo-restaurant-one',
      'content-type': 'application/json',
    };
    const malformed = await app.request('/api/settings', {
      method: 'PATCH',
      headers,
      body: '{invalid',
    });
    expect(malformed.status).toBe(400);
    expect(await service.getSettings(scope)).toEqual(before);
    await patch({ deliveryFeeCents: 351 });
    const winning = await service.getSettings(scope);
    const stale = await app.request('/api/settings', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        expectedVersion: before.version,
        patch: { deliveryFeeCents: 1, pickupEnabled: false },
      }),
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: {
        code: 'VERSION_CONFLICT',
        details: {
          currentVersion: winning.version,
          action: expect.any(String),
        },
      },
    });
    expect(await service.getSettings(scope)).toEqual(winning);
  });

  test('unchanged-total repricing follows total-only review policy and snapshots current prices', async () => {
    const quoted = await quote('delivery');
    const item = (await service.listMenuItems(scope)).find(
      (entry) => entry.id === itemId,
    )!;
    await service.updateMenuItem(scope, itemId, {
      expectedVersion: item.version,
      patch: { priceCents: 1235 },
    });
    await patch({ deliveryFeeCents: 348 }); // +2 item cents offset by -2 fee cents.
    const created = await service.submitOrder(scope, {
      quoteId: quoted.id,
      idempotencyKey: 'same-total',
    });
    expect(created).toMatchObject({
      subtotalCents: 2470,
      deliveryFeeCents: 348,
      totalCents: quoted.totalCents,
    });
    expect(created.items).toEqual([
      expect.objectContaining({ unitPriceCents: 1235, lineTotalCents: 2470 }),
    ]);
    expect(await service.getOrder(scope, created.id)).toEqual(created);
    expect(created.history).toHaveLength(1);
  });

  test('competing HTTP settings operators receive one complete winner and one actionable 409', async () => {
    const peerDb = orderingDatabase();
    try {
      const left = createApp({ pool, clock });
      const right = createApp({ pool: peerDb.pool, clock });
      const headers = {
        authorization: 'Bearer demo-restaurant-one',
        'content-type': 'application/json',
      };
      const observed = await Promise.all([
        left.request('/api/settings', { headers }),
        right.request('/api/settings', { headers }),
      ]);
      const initial: Awaited<ReturnType<typeof service.getSettings>> =
        await observed[0]!.json();
      expect(await observed[1]!.json()).toEqual(initial);
      const changes = [
        { deliveryFeeCents: 101, pickupMinimumSubtotalCents: 11 },
        { deliveryFeeCents: 202, pickupMinimumSubtotalCents: 22 },
      ];
      const results = await Promise.all(
        [left, right].map((app, index) =>
          app.request('/api/settings', {
            method: 'PATCH',
            headers,
            body: JSON.stringify({
              expectedVersion: initial.version,
              patch: changes[index],
            }),
          }),
        ),
      );
      expect(results.map((response) => response.status).sort()).toEqual([
        200, 409,
      ]);
      const winning: typeof initial = await results
        .find((response) => response.status === 200)!
        .json();
      expect(
        await results.find((response) => response.status === 409)!.json(),
      ).toMatchObject({
        error: {
          code: 'VERSION_CONFLICT',
          details: {
            currentVersion: initial.version + 1,
            action: expect.stringMatching(/refresh/i),
          },
        },
      });
      const completePatch = changes.find(
        (change) => change.deliveryFeeCents === winning.deliveryFeeCents,
      )!;
      expect(winning).toEqual({
        ...initial,
        ...completePatch,
        version: initial.version + 1,
      });
      expect(await service.getSettings(scope)).toEqual(winning);
    } finally {
      await peerDb.pool.end();
    }
  });

  test('competing HTTP order actions commit one transition and one coherent history event', async () => {
    const initial = await order();
    const peerDb = orderingDatabase();
    try {
      const left = createApp({ pool, clock });
      const right = createApp({ pool: peerDb.pool, clock });
      const headers = {
        authorization: 'Bearer demo-restaurant-one',
        'content-type': 'application/json',
      };
      const observed = await Promise.all(
        [left, right].map((app) =>
          app.request(`/api/orders/${initial.id}`, { headers }),
        ),
      );
      expect(await observed[0]!.json()).toEqual(initial);
      expect(await observed[1]!.json()).toEqual(initial);
      const results = await Promise.all(
        [left, right].map((app, index) =>
          app.request(`/api/orders/${initial.id}/actions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              expectedVersion: initial.version,
              action: index === 0 ? 'accept' : 'cancel',
            }),
          }),
        ),
      );
      expect(results.map((response) => response.status).sort()).toEqual([
        200, 409,
      ]);
      const winning: typeof initial = await results
        .find((response) => response.status === 200)!
        .json();
      expect(['accepted', 'cancelled']).toContain(winning.status);
      expect(
        await results.find((response) => response.status === 409)!.json(),
      ).toMatchObject({
        error: {
          code: 'VERSION_CONFLICT',
          details: {
            currentVersion: initial.version + 1,
            action: expect.stringMatching(/refresh/i),
          },
        },
      });
      const stored = await service.getOrder(scope, initial.id);
      expect(stored).toEqual(winning);
      expect(stored).toEqual({
        ...initial,
        status: winning.status,
        version: initial.version + 1,
        history: [
          ...initial.history,
          expect.objectContaining({
            action: winning.status === 'accepted' ? 'accept' : 'cancel',
            fromStatus: initial.status,
            toStatus: winning.status,
            version: initial.version + 1,
          }),
        ],
      });
    } finally {
      await peerDb.pool.end();
    }
  });

  test('competing settings updates use independent DB sessions and have one complete winner', async () => {
    const initial = await service.getSettings(scope);
    // Distinct pools guarantee separate PostgreSQL sessions rather than sharing
    // a rollback transaction. Both callers hold the same observed version.
    const peerDb = orderingDatabase();
    try {
      const peer = createOrderingService({ pool: peerDb.pool, clock });
      const results = await Promise.allSettled([
        service.updateSettings(scope, {
          expectedVersion: initial.version,
          patch: { deliveryFeeCents: 100, pickupMinimumSubtotalCents: 10 },
        }),
        peer.updateSettings(scope, {
          expectedVersion: initial.version,
          patch: { deliveryFeeCents: 200, pickupMinimumSubtotalCents: 20 },
        }),
      ]);
      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      const rejected = results.find((result) => result.status === 'rejected');
      expect(rejected).toMatchObject({
        reason: {
          code: 'VERSION_CONFLICT',
          details: { currentVersion: initial.version + 1 },
        },
      });
      const stored = await service.getSettings(scope);
      expect(stored.version).toBe(initial.version + 1);
      expect([
        [100, 10],
        [200, 20],
      ]).toContainEqual([
        stored.deliveryFeeCents,
        stored.pickupMinimumSubtotalCents,
      ]);
    } finally {
      await peerDb.pool.end();
    }
  });

  test('competing order actions persist one transition/history and return a version conflict', async () => {
    const initial = await order();
    const peerDb = orderingDatabase();
    try {
      const peer = createOrderingService({ pool: peerDb.pool, clock });
      const results = await Promise.allSettled([
        service.actOnOrder(scope, initial.id, {
          expectedVersion: initial.version,
          action: 'accept',
        }),
        peer.actOnOrder(scope, initial.id, {
          expectedVersion: initial.version,
          action: 'cancel',
        }),
      ]);
      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        results.find((result) => result.status === 'rejected'),
      ).toMatchObject({ reason: { code: 'VERSION_CONFLICT' } });
      const stored = await service.getOrder(scope, initial.id);
      expect(['accepted', 'cancelled']).toContain(stored.status);
      expect(stored.version).toBe(initial.version + 1);
      expect(stored.history).toHaveLength(2);
    } finally {
      await peerDb.pool.end();
    }
  });
});
