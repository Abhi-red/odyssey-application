import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
  check,
  unique,
  foreignKey,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { createSelectSchema, createInsertSchema } from 'drizzle-zod';

export type DayWindow = { open: string; close: string } | null;
export type Settings = {
  acceptingOrders: boolean;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  timezone: string;
  openingHours: Record<
    'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun',
    DayWindow
  >;
  preparationTimeMinutes: number;
  pickupMinimumSubtotalCents: number;
  deliveryMinimumSubtotalCents: number;
  deliveryFeeCents: number;
  autoAccept: boolean;
};
export type SnapshotItem = {
  menuItemId: string;
  quantity: number;
  name: string;
  unitPriceCents: number;
  lineTotalCents: number;
};
export type Snapshot = {
  customerId: string;
  fulfillment: 'pickup' | 'delivery';
  items: SnapshotItem[];
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  fulfillmentAt: string;
};

export const restaurants = pgTable(
  'restaurants',
  {
    id: uuid().primaryKey(),
    name: text().notNull(),
    token: text().notNull().unique(),
    settings: jsonb().$type<Settings>().notNull(),
    version: integer().notNull().default(1),
  },
  (t) => [check('restaurant_version_positive', sql`${t.version} > 0`)],
);
export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    name: text().notNull(),
    description: text().notNull().default(''),
    priceCents: integer('price_cents').notNull(),
    available: boolean().notNull().default(true),
    version: integer().notNull().default(1),
  },
  (t) => [
    index('menu_restaurant_idx').on(t.restaurantId),
    check('menu_price_nonnegative', sql`${t.priceCents} >= 0`),
    check('menu_version_positive', sql`${t.version} > 0`),
  ],
);
export const customers = pgTable(
  'customers',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    name: text().notNull(),
    email: text().notNull(),
  },
  (t) => [index('customers_restaurant_idx').on(t.restaurantId)],
);
export const quotes = pgTable(
  'quotes',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    snapshot: jsonb().$type<Snapshot>().notNull(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [unique('quotes_tenant_id_unique').on(t.id, t.restaurantId)],
);
export const orderStatuses = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'completed',
  'cancelled',
  'rejected',
] as const;
export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    quoteId: uuid('quote_id')
      .notNull()
      .references(() => quotes.id),
    idempotencyKey: text('idempotency_key').notNull(),
    snapshot: jsonb().$type<Snapshot>().notNull(),
    status: text({ enum: orderStatuses }).notNull(),
    version: integer().notNull().default(1),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [
    uniqueIndex('orders_retry_key_unique').on(t.restaurantId, t.idempotencyKey),
    index('orders_restaurant_idx').on(t.restaurantId),
    unique('orders_tenant_id_unique').on(t.id, t.restaurantId),
    foreignKey({
      name: 'orders_quote_tenant_fk',
      columns: [t.quoteId, t.restaurantId],
      foreignColumns: [quotes.id, quotes.restaurantId],
    }),
    check('order_version_positive', sql`${t.version} > 0`),
    check(
      'order_status_valid',
      sql`${t.status} in ('pending','accepted','preparing','ready','completed','cancelled','rejected')`,
    ),
  ],
);
export const orderHistory = pgTable(
  'order_history',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id),
    action: text().notNull(),
    fromStatus: text({ enum: orderStatuses }),
    toStatus: text({ enum: orderStatuses }).notNull(),
    version: integer().notNull(),
    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [
    unique('history_order_version_unique').on(t.orderId, t.version),
    foreignKey({
      name: 'history_order_tenant_fk',
      columns: [t.orderId, t.restaurantId],
      foreignColumns: [orders.id, orders.restaurantId],
    }),
    check('history_version_positive', sql`${t.version} > 0`),
    check(
      'history_status_valid',
      sql`${t.toStatus} in ('pending','accepted','preparing','ready','completed','cancelled','rejected') and (${t.fromStatus} is null or ${t.fromStatus} in ('pending','accepted','preparing','ready','completed','cancelled','rejected'))`,
    ),
  ],
);
export const restaurantSelectSchema = createSelectSchema(restaurants);
export const menuItemSelectSchema = createSelectSchema(menuItems);
export const menuItemInsertSchema = createInsertSchema(menuItems);
export const customerSelectSchema = createSelectSchema(customers);
export const customerInsertSchema = createInsertSchema(customers);
export const quoteSelectSchema = createSelectSchema(quotes);
export const orderSelectSchema = createSelectSchema(orders);
export const historySelectSchema = createSelectSchema(orderHistory);

export type AssistantMessage = { role: 'user' | 'assistant'; content: string };
export type ProposalPayload =
  | { expectedVersion: number; patch: Partial<Settings> }
  | {
      orderId: string;
      expectedVersion: number;
      action:
        | 'accept'
        | 'reject'
        | 'cancel'
        | 'start_preparing'
        | 'mark_ready'
        | 'complete';
    };
export const assistantConversations = pgTable(
  'assistant_conversations',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    messages: jsonb().$type<AssistantMessage[]>().notNull(),
    version: integer().notNull().default(1),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [unique('conversation_tenant_unique').on(t.id, t.restaurantId)],
);
export const assistantProposals = pgTable(
  'assistant_proposals',
  {
    id: uuid().primaryKey(),
    restaurantId: uuid('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => assistantConversations.id),
    type: text({ enum: ['settings', 'order_action'] }).notNull(),
    payload: jsonb().$type<ProposalPayload>().notNull(),
    summary: jsonb()
      .$type<{ description: string; before: unknown; after: unknown }>()
      .notNull(),
    status: text({ enum: ['pending', 'applied', 'rejected', 'expired'] })
      .notNull()
      .default('pending'),
    outcome: jsonb().$type<unknown>(),
    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
    expiresAt: timestamp('expires_at', {
      withTimezone: true,
      mode: 'string',
    }).notNull(),
  },
  (t) => [
    foreignKey({
      name: 'proposal_conversation_tenant_fk',
      columns: [t.conversationId, t.restaurantId],
      foreignColumns: [
        assistantConversations.id,
        assistantConversations.restaurantId,
      ],
    }),
    check(
      'proposal_status_valid',
      sql`${t.status} in ('pending','applied','rejected','expired')`,
    ),
  ],
);
