import { DateTime } from 'luxon';
import { z } from 'zod';
import {
  drizzle,
  eq,
  and,
  asc,
  desc,
  sql,
  restaurants,
  menuItems,
  customers,
  quotes,
  orders,
  orderHistory,
  type DatabasePool,
  type Settings,
  type Snapshot,
  type OrderingTransaction,
} from '@odyssey/db';

export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };
export type Scope = { restaurantId: string };
export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
export * from './schemas';
import {
  settingsDataSchema,
  updateSettingsSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  createCustomerSchema,
  quoteInputSchema,
  submitOrderSchema,
  orderActionSchema,
  orderActions,
  type QuoteInput,
  type OrderStatus,
} from './schemas';
const id = z.string().uuid();
const transitions: Record<
  OrderStatus,
  Partial<Record<(typeof orderActions)[number], OrderStatus>>
> = {
  pending: { accept: 'accepted', reject: 'rejected', cancel: 'cancelled' },
  accepted: { start_preparing: 'preparing', cancel: 'cancelled' },
  preparing: { mark_ready: 'ready', cancel: 'cancelled' },
  ready: { complete: 'completed', cancel: 'cancelled' },
  completed: {},
  cancelled: {},
  rejected: {},
};
export function getAllowedOrderActions(status: OrderStatus) {
  return Object.keys(transitions[status]) as (typeof orderActions)[number][];
}
export function getOrderActionTarget(
  status: OrderStatus,
  action: (typeof orderActions)[number],
) {
  return transitions[status][action];
}
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new DomainError('VALIDATION_ERROR', 'Invalid request', 400, {
      issues: result.error.issues,
    });
  return result.data;
}
function missing(): never {
  throw new DomainError(
    'NOT_FOUND',
    'Resource not found in this restaurant',
    404,
  );
}
function conflict(currentVersion: number): never {
  throw new DomainError(
    'VERSION_CONFLICT',
    'State changed; refresh and review before retrying',
    409,
    {
      currentVersion,
      action: 'Refresh the current state and retry with its version',
    },
  );
}
function safeMoney(value: number) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647)
    throw new DomainError(
      'VALIDATION_ERROR',
      'Order total exceeds supported integer cents range',
      400,
    );
  return value;
}
function iso(value: string) {
  return new Date(value).toISOString();
}
function flattenQuote(row: typeof quotes.$inferSelect) {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    ...row.snapshot,
    createdAt: iso(row.createdAt),
  };
}
function flattenOrder(row: typeof orders.$inferSelect) {
  const { snapshot, ...rest } = row;
  return { ...rest, ...snapshot, createdAt: iso(row.createdAt) };
}

export function createOrderingService({
  pool,
  clock = systemClock,
  transaction,
}: {
  pool: DatabasePool;
  clock?: Clock;
  /** Internal reuse only: caller owns transaction, lock ordering and commit. */
  transaction?: OrderingTransaction;
}) {
  const rootDb = drizzle(pool);
  const db = transaction ?? rootDb;
  type Tx = OrderingTransaction;
  function transact<T>(
    callback: (tx: Tx) => Promise<T>,
    config?: Parameters<typeof rootDb.transaction>[1],
  ): Promise<T> {
    return transaction
      ? callback(transaction)
      : rootDb.transaction(callback, config);
  }
  const scoped = (restaurantId: string) =>
    eq(restaurants.id, parse(id, restaurantId));
  async function restaurant(tx: Tx, scope: Scope) {
    parse(id, scope.restaurantId);
    await tx.execute(
      sql`select id from restaurants where id = ${scope.restaurantId} for update`,
    );
    const [row] = await tx
      .select()
      .from(restaurants)
      .where(scoped(scope.restaurantId));
    return row ?? missing();
  }
  async function detail(tx: Tx, scope: Scope, orderId: string) {
    const [row] = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, parse(id, orderId)),
          eq(orders.restaurantId, scope.restaurantId),
        ),
      );
    if (!row) return missing();
    const history = await tx
      .select()
      .from(orderHistory)
      .where(
        and(
          eq(orderHistory.orderId, row.id),
          eq(orderHistory.restaurantId, scope.restaurantId),
        ),
      )
      .orderBy(asc(orderHistory.version));
    return {
      ...flattenOrder(row),
      history: history.map((h) => ({ ...h, occurredAt: iso(h.occurredAt) })),
    };
  }
  function isOpen(settings: Settings, at: Date) {
    const local = DateTime.fromJSDate(at, { zone: settings.timezone });
    const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
    const today = settings.openingHours[days[local.weekday - 1]!];
    const yesterday = settings.openingHours[days[(local.weekday + 5) % 7]!];
    const minute = local.hour * 60 + local.minute;
    const minutes = (s: string) =>
      Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
    if (today) {
      const start = minutes(today.open),
        end = minutes(today.close);
      if (start < end ? minute >= start && minute < end : minute >= start)
        return true;
    }
    return (
      !!yesterday &&
      minutes(yesterday.open) > minutes(yesterday.close) &&
      minute < minutes(yesterday.close)
    );
  }
  async function evaluate(
    tx: Tx,
    scope: Scope,
    settings: Settings,
    input: QuoteInput,
  ) {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, input.customerId),
          eq(customers.restaurantId, scope.restaurantId),
        ),
      );
    if (!customer) return missing();
    const currentItems = await tx
      .select()
      .from(menuItems)
      .where(eq(menuItems.restaurantId, scope.restaurantId));
    const blockers: { code: string; message: string }[] = [];
    const block = (code: string, message: string) =>
      blockers.push({ code, message });
    if (!settings.acceptingOrders)
      block('ORDERING_DISABLED', 'Restaurant is not accepting new orders');
    if (input.fulfillment === 'pickup' && !settings.pickupEnabled)
      block('PICKUP_DISABLED', 'Pickup is disabled');
    if (input.fulfillment === 'delivery' && !settings.deliveryEnabled)
      block('DELIVERY_DISABLED', 'Delivery is disabled');
    const fulfillmentAt = new Date(
      clock.now().getTime() + settings.preparationTimeMinutes * 60_000,
    );
    if (!isOpen(settings, fulfillmentAt))
      block('CLOSED', 'ASAP fulfillment falls outside opening hours');
    const items = input.items.map((item) => {
      const menu = currentItems.find((m) => m.id === item.menuItemId);
      if (!menu) return missing();
      if (!menu.available)
        block('ITEM_UNAVAILABLE', `Menu item ${menu.id} is unavailable`);
      return {
        ...item,
        name: menu.name,
        unitPriceCents: menu.priceCents,
        lineTotalCents: safeMoney(menu.priceCents * item.quantity),
      };
    });
    const subtotalCents = safeMoney(
      items.reduce((total, item) => total + item.lineTotalCents, 0),
    );
    const minimum =
      input.fulfillment === 'pickup'
        ? settings.pickupMinimumSubtotalCents
        : settings.deliveryMinimumSubtotalCents;
    if (subtotalCents < minimum)
      block(
        'MINIMUM_NOT_MET',
        `Subtotal must be at least ${minimum} cents for ${input.fulfillment}`,
      );
    const deliveryFeeCents =
      input.fulfillment === 'delivery' ? settings.deliveryFeeCents : 0;
    const snapshot: Snapshot = {
      customerId: input.customerId,
      fulfillment: input.fulfillment,
      items,
      subtotalCents,
      deliveryFeeCents,
      totalCents: safeMoney(subtotalCents + deliveryFeeCents),
      fulfillmentAt: fulfillmentAt.toISOString(),
    };
    return {
      snapshot,
      eligible: blockers.length === 0,
      blockers,
      fulfillmentAt: snapshot.fulfillmentAt,
    };
  }
  return {
    async authenticate(token: string): Promise<Scope> {
      const [row] = await db
        .select({ id: restaurants.id })
        .from(restaurants)
        .where(eq(restaurants.token, token));
      if (!row)
        throw new DomainError('UNAUTHORIZED', 'Invalid bearer token', 401);
      return { restaurantId: row.id };
    },
    async getRestaurant(scope: Scope) {
      const [row] = await db
        .select({ id: restaurants.id, name: restaurants.name })
        .from(restaurants)
        .where(scoped(scope.restaurantId));
      return row ?? missing();
    },
    async getSettings(scope: Scope) {
      const [row] = await db
        .select()
        .from(restaurants)
        .where(scoped(scope.restaurantId));
      if (!row) return missing();
      return { ...row.settings, version: row.version };
    },
    async updateSettings(scope: Scope, value: unknown) {
      const input = parse(updateSettingsSchema, value);
      return transact(async (tx) => {
        const row = await restaurant(tx, scope);
        if (row.version !== input.expectedVersion) return conflict(row.version);
        const settings = parse(settingsDataSchema, {
          ...row.settings,
          ...input.patch,
        });
        const [updated] = await tx
          .update(restaurants)
          .set({ settings, version: row.version + 1 })
          .where(
            and(
              eq(restaurants.id, scope.restaurantId),
              eq(restaurants.version, input.expectedVersion),
            ),
          )
          .returning();
        return { ...updated!.settings, version: updated!.version };
      });
    },
    async listMenuItems(scope: Scope) {
      return db
        .select()
        .from(menuItems)
        .where(eq(menuItems.restaurantId, scope.restaurantId))
        .orderBy(asc(menuItems.id));
    },
    async createMenuItem(scope: Scope, value: unknown) {
      const input = parse(createMenuItemSchema, value);
      return transact(async (tx) => {
        await restaurant(tx, scope);
        const [row] = await tx
          .insert(menuItems)
          .values({
            id: crypto.randomUUID(),
            restaurantId: scope.restaurantId,
            ...input,
          })
          .returning();
        return row!;
      });
    },
    async updateMenuItem(scope: Scope, itemId: string, value: unknown) {
      const input = parse(updateMenuItemSchema, value);
      parse(id, itemId);
      return transact(async (tx) => {
        await restaurant(tx, scope);
        const [row] = await tx
          .select()
          .from(menuItems)
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.restaurantId, scope.restaurantId),
            ),
          );
        if (!row) return missing();
        if (row.version !== input.expectedVersion) return conflict(row.version);
        const [updated] = await tx
          .update(menuItems)
          .set({ ...input.patch, version: row.version + 1 })
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.restaurantId, scope.restaurantId),
              eq(menuItems.version, input.expectedVersion),
            ),
          )
          .returning();
        return updated!;
      });
    },
    async listCustomers(scope: Scope) {
      return db
        .select()
        .from(customers)
        .where(eq(customers.restaurantId, scope.restaurantId))
        .orderBy(asc(customers.id));
    },
    async createCustomer(scope: Scope, value: unknown) {
      const input = parse(createCustomerSchema, value);
      return transact(async (tx) => {
        await restaurant(tx, scope);
        const [row] = await tx
          .insert(customers)
          .values({
            id: crypto.randomUUID(),
            restaurantId: scope.restaurantId,
            ...input,
          })
          .returning();
        return row!;
      });
    },
    async getCustomer(scope: Scope, customerId: string) {
      const [row] = await db
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.id, parse(id, customerId)),
            eq(customers.restaurantId, scope.restaurantId),
          ),
        );
      return row ?? missing();
    },
    async diagnoseEligibility(scope: Scope, value: unknown) {
      const input = parse(quoteInputSchema, value);
      return transact(async (tx) => {
        const row = await restaurant(tx, scope);
        const { eligible, blockers, fulfillmentAt } = await evaluate(
          tx,
          scope,
          row.settings,
          input,
        );
        return { eligible, blockers, fulfillmentAt };
      });
    },
    async diagnoseOrdering(
      scope: Scope,
      fulfillment: 'pickup' | 'delivery' = 'delivery',
    ) {
      return transact(async (tx) => {
        const row = await restaurant(tx, scope);
        const settings = row.settings;
        const menu = await tx
          .select()
          .from(menuItems)
          .where(eq(menuItems.restaurantId, scope.restaurantId));
        const fulfillmentAt = new Date(
          clock.now().getTime() + settings.preparationTimeMinutes * 60_000,
        );
        const blockers: { code: string; message: string }[] = [];
        if (!settings.acceptingOrders)
          blockers.push({
            code: 'ORDERING_DISABLED',
            message: 'Restaurant is not accepting orders',
          });
        if (fulfillment === 'delivery' && !settings.deliveryEnabled)
          blockers.push({
            code: 'DELIVERY_DISABLED',
            message: 'Delivery is disabled',
          });
        if (fulfillment === 'pickup' && !settings.pickupEnabled)
          blockers.push({
            code: 'PICKUP_DISABLED',
            message: 'Pickup is disabled',
          });
        if (!isOpen(settings, fulfillmentAt))
          blockers.push({
            code: 'CLOSED',
            message: 'ASAP fulfillment falls outside opening hours',
          });
        if (!menu.some((item) => item.available))
          blockers.push({
            code: 'NO_AVAILABLE_ITEMS',
            message: 'No menu items are available',
          });
        return {
          fulfillment,
          settings: { ...settings, version: row.version },
          menu,
          blockers,
          fulfillmentAt: fulfillmentAt.toISOString(),
          caveat:
            'No cart supplied: quantities, selected item availability and minimum subtotal eligibility cannot be determined.',
        };
      });
    },
    async createQuote(scope: Scope, value: unknown) {
      const input = parse(quoteInputSchema, value);
      return transact(async (tx) => {
        const row = await restaurant(tx, scope);
        const result = await evaluate(tx, scope, row.settings, input);
        if (!result.eligible)
          throw new DomainError(
            'INELIGIBLE_ORDER',
            'Order cannot be fulfilled',
            422,
            { blockers: result.blockers },
          );
        const [quote] = await tx
          .insert(quotes)
          .values({
            id: crypto.randomUUID(),
            restaurantId: scope.restaurantId,
            snapshot: result.snapshot,
            createdAt: clock.now().toISOString(),
          })
          .returning();
        return flattenQuote(quote!);
      });
    },
    async submitOrder(scope: Scope, value: unknown) {
      const input = parse(submitOrderSchema, value);
      return transact(async (tx) => {
        const row = await restaurant(tx, scope);
        const [existing] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.restaurantId, scope.restaurantId),
              eq(orders.idempotencyKey, input.idempotencyKey),
            ),
          );
        if (existing) {
          if (existing.quoteId !== input.quoteId)
            throw new DomainError(
              'IDEMPOTENCY_CONFLICT',
              'Retry identity was already used for a different quote',
              409,
            );
          return detail(tx, scope, existing.id);
        }
        const [quote] = await tx
          .select()
          .from(quotes)
          .where(
            and(
              eq(quotes.id, input.quoteId),
              eq(quotes.restaurantId, scope.restaurantId),
            ),
          );
        if (!quote) return missing();
        const current = await evaluate(
          tx,
          scope,
          row.settings,
          parse(quoteInputSchema, {
            customerId: quote.snapshot.customerId,
            fulfillment: quote.snapshot.fulfillment,
            items: quote.snapshot.items.map(({ menuItemId, quantity }) => ({
              menuItemId,
              quantity,
            })),
          }),
        );
        if (!current.eligible)
          throw new DomainError(
            'INELIGIBLE_ORDER',
            'Order can no longer be fulfilled',
            422,
            { blockers: current.blockers },
          );
        if (current.snapshot.totalCents !== quote.snapshot.totalCents)
          throw new DomainError(
            'QUOTE_CHANGED',
            'Total changed; request and review a fresh quote before submitting',
            409,
            {
              requiresReview: true,
              quotedTotalCents: quote.snapshot.totalCents,
              currentTotalCents: current.snapshot.totalCents,
              action: 'Create and review a fresh quote',
            },
          );
        const orderId = crypto.randomUUID();
        const now = clock.now().toISOString();
        const status = row.settings.autoAccept ? 'accepted' : 'pending';
        await tx.insert(orders).values({
          id: orderId,
          restaurantId: scope.restaurantId,
          quoteId: quote.id,
          idempotencyKey: input.idempotencyKey,
          snapshot: current.snapshot,
          status,
          createdAt: now,
        });
        await tx.insert(orderHistory).values({
          id: crypto.randomUUID(),
          restaurantId: scope.restaurantId,
          orderId,
          action: 'created',
          fromStatus: null,
          toStatus: status,
          version: 1,
          occurredAt: now,
        });
        return detail(tx, scope, orderId);
      });
    },
    async listOrders(scope: Scope) {
      return (
        await db
          .select()
          .from(orders)
          .where(eq(orders.restaurantId, scope.restaurantId))
          .orderBy(desc(orders.createdAt), asc(orders.id))
      ).map(flattenOrder);
    },
    async getOrder(scope: Scope, orderId: string) {
      return transact((tx) => detail(tx, scope, orderId), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      });
    },
    async actOnOrder(scope: Scope, orderId: string, value: unknown) {
      const input = parse(orderActionSchema, value);
      parse(id, orderId);
      return transact(async (tx) => {
        await restaurant(tx, scope);
        const current = await detail(tx, scope, orderId);
        if (current.version !== input.expectedVersion)
          return conflict(current.version);
        const status = transitions[current.status][input.action];
        if (!status)
          throw new DomainError(
            'INVALID_TRANSITION',
            `Cannot ${input.action} an order in ${current.status}`,
            409,
            { allowedActions: Object.keys(transitions[current.status]) },
          );
        await tx
          .update(orders)
          .set({ status, version: current.version + 1 })
          .where(
            and(
              eq(orders.id, orderId),
              eq(orders.restaurantId, scope.restaurantId),
              eq(orders.version, input.expectedVersion),
            ),
          );
        await tx.insert(orderHistory).values({
          id: crypto.randomUUID(),
          restaurantId: scope.restaurantId,
          orderId,
          action: input.action,
          fromStatus: current.status,
          toStatus: status,
          version: current.version + 1,
          occurredAt: clock.now().toISOString(),
        });
        return detail(tx, scope, orderId);
      });
    },
  };
}
export type OrderingService = ReturnType<typeof createOrderingService>;
