import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import {
  restaurants,
  menuItems,
  customers,
  quotes,
  orders,
  orderHistory,
  type Settings,
  type Snapshot,
} from './schema';

export const DEMO = {
  restaurantOneId: '11111111-1111-4111-8111-111111111111',
  restaurantTwoId: '22222222-2222-4222-8222-222222222222',
  tokenOne: 'demo-restaurant-one',
  tokenTwo: 'demo-restaurant-two',
  customerOneId: '33333333-3333-4333-8333-333333333331',
  customerTwoId: '33333333-3333-4333-8333-333333333332',
  menuItemOneId: '44444444-4444-4444-8444-444444444441',
  menuItemTwoId: '44444444-4444-4444-8444-444444444442',
  orderOneId: '66666666-6666-4666-8666-666666666661',
  orderTwoId: '66666666-6666-4666-8666-666666666662',
} as const;

export async function migrateDatabase(pool: Pool) {
  await migrate(drizzle(pool), {
    migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)),
  });
}

export async function seedDatabase(pool: Pool) {
  const baseline: Settings = {
    acceptingOrders: true,
    pickupEnabled: true,
    deliveryEnabled: true,
    timezone: 'Europe/Berlin',
    openingHours: {
      mon: { open: '09:00', close: '23:00' },
      tue: { open: '09:00', close: '23:00' },
      wed: { open: '09:00', close: '23:00' },
      thu: { open: '09:00', close: '23:00' },
      fri: { open: '09:00', close: '23:00' },
      sat: { open: '09:00', close: '23:00' },
      sun: { open: '09:00', close: '23:00' },
    },
    preparationTimeMinutes: 20,
    pickupMinimumSubtotalCents: 500,
    deliveryMinimumSubtotalCents: 1500,
    deliveryFeeCents: 350,
    autoAccept: false,
  };
  await drizzle(pool).transaction(async (tx) => {
    // Serialize seed reruns too; ON CONFLICT never resets existing operator data.
    await tx.execute(sql`select pg_advisory_xact_lock(762104)`);
    const demos = [
      {
        restaurantId: DEMO.restaurantOneId,
        customerId: DEMO.customerOneId,
        menuItemId: DEMO.menuItemOneId,
        orderId: DEMO.orderOneId,
        quoteId: '55555555-5555-4555-8555-555555555551',
        historyId: '77777777-7777-4777-8777-777777777771',
        token: DEMO.tokenOne,
        name: 'Odyssey Kitchen',
        item: 'Margherita',
        price: 1200,
        settings: baseline,
      },
      {
        restaurantId: DEMO.restaurantTwoId,
        customerId: DEMO.customerTwoId,
        menuItemId: DEMO.menuItemTwoId,
        orderId: DEMO.orderTwoId,
        quoteId: '55555555-5555-4555-8555-555555555552',
        historyId: '77777777-7777-4777-8777-777777777772',
        token: DEMO.tokenTwo,
        name: 'Harbour Bowl',
        item: 'Vegetable bowl',
        price: 1600,
        settings: {
          ...baseline,
          timezone: 'America/New_York',
          deliveryEnabled: false,
          preparationTimeMinutes: 10,
          pickupMinimumSubtotalCents: 0,
          deliveryMinimumSubtotalCents: 2500,
          deliveryFeeCents: 500,
          autoAccept: true,
        },
      },
    ];
    for (const demo of demos) {
      await tx
        .insert(restaurants)
        .values({
          id: demo.restaurantId,
          name: demo.name,
          token: demo.token,
          settings: demo.settings,
        })
        .onConflictDoNothing();
      await tx
        .insert(menuItems)
        .values({
          id: demo.menuItemId,
          restaurantId: demo.restaurantId,
          name: demo.item,
          description: 'Seed menu item',
          priceCents: demo.price,
          available: true,
        })
        .onConflictDoNothing();
      await tx
        .insert(customers)
        .values({
          id: demo.customerId,
          restaurantId: demo.restaurantId,
          name: 'Demo customer',
          email: `customer-${demo.token === DEMO.tokenOne ? 'one' : 'two'}@example.test`,
        })
        .onConflictDoNothing();
      const createdAt = '2026-12-01T17:00:00.000Z';
      const snapshot: Snapshot = {
        customerId: demo.customerId,
        fulfillment: 'pickup',
        items: [
          {
            menuItemId: demo.menuItemId,
            quantity: 1,
            name: demo.item,
            unitPriceCents: demo.price,
            lineTotalCents: demo.price,
          },
        ],
        subtotalCents: demo.price,
        deliveryFeeCents: 0,
        totalCents: demo.price,
        fulfillmentAt: new Date(
          Date.parse(createdAt) + demo.settings.preparationTimeMinutes * 60_000,
        ).toISOString(),
      };
      await tx
        .insert(quotes)
        .values({
          id: demo.quoteId,
          restaurantId: demo.restaurantId,
          snapshot,
          createdAt,
        })
        .onConflictDoNothing();
      // A completed historical order with coherent full lifecycle history.
      await tx
        .insert(orders)
        .values({
          id: demo.orderId,
          restaurantId: demo.restaurantId,
          quoteId: demo.quoteId,
          idempotencyKey: `seed-${demo.token}`,
          snapshot,
          status: 'completed',
          version: 4,
          createdAt,
        })
        .onConflictDoNothing();
      const steps = [
        { action: 'created', fromStatus: null, toStatus: 'accepted' },
        {
          action: 'start_preparing',
          fromStatus: 'accepted',
          toStatus: 'preparing',
        },
        { action: 'mark_ready', fromStatus: 'preparing', toStatus: 'ready' },
        { action: 'complete', fromStatus: 'ready', toStatus: 'completed' },
      ] as const;
      // Creation starts accepted for these preexisting historical orders.
      for (const [index, step] of steps.entries()) {
        const historyId =
          demo.historyId.slice(0, -2) +
          (demo.token === DEMO.tokenOne ? '1' : '2') +
          String(index + 1);
        await tx
          .insert(orderHistory)
          .values({
            id: historyId,
            restaurantId: demo.restaurantId,
            orderId: demo.orderId,
            ...step,
            version: index + 1,
            occurredAt: new Date(
              Date.parse(createdAt) + index * 600_000,
            ).toISOString(),
          })
          .onConflictDoNothing();
      }
    }
  });
}
