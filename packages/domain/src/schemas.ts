import { IANAZone } from 'luxon';
import { z } from 'zod';
import {
  menuItemSelectSchema,
  menuItemInsertSchema,
  customerSelectSchema,
  customerInsertSchema,
} from '@odyssey/db';

export const domainErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
const id = z.string().uuid();
const cents = z.number().int().min(0).max(2_147_483_647);
const version = z.number().int().positive();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const windowSchema = z
  .object({ open: time, close: time })
  .strict()
  .refine((v) => v.open !== v.close, {
    message: 'Opening and closing times must differ',
  })
  .nullable();
export const openingHoursSchema = z
  .object({
    mon: windowSchema,
    tue: windowSchema,
    wed: windowSchema,
    thu: windowSchema,
    fri: windowSchema,
    sat: windowSchema,
    sun: windowSchema,
  })
  .strict();
export const settingsPatchSchema = z
  .object({
    acceptingOrders: z.boolean(),
    pickupEnabled: z.boolean(),
    deliveryEnabled: z.boolean(),
    timezone: z
      .string()
      .refine((zone) => IANAZone.isValidZone(zone), 'Must be an IANA timezone'),
    openingHours: openingHoursSchema,
    preparationTimeMinutes: z.number().int().min(0).max(1440),
    pickupMinimumSubtotalCents: cents,
    deliveryMinimumSubtotalCents: cents,
    deliveryFeeCents: cents,
    autoAccept: z.boolean(),
  })
  .strict()
  .partial();
export const settingsDataSchema = settingsPatchSchema.required();
export const settingsSchema = settingsDataSchema.extend({ version });
export const updateSettingsSchema = z
  .object({
    expectedVersion: version,
    patch: settingsPatchSchema.refine(
      (p) => Object.keys(p).length > 0,
      'Supply at least one setting',
    ),
  })
  .strict();
export const restaurantSchema = z.object({ id, name: z.string() });
export const menuItemSchema = menuItemSelectSchema;
const menuFields = {
  name: z.string().trim().min(1).max(200),
  description: z.string().max(4000).default(''),
  priceCents: cents,
  available: z.boolean().default(true),
};
export const createMenuItemSchema = menuItemInsertSchema
  .pick({ name: true, description: true, priceCents: true, available: true })
  .extend(menuFields)
  .strict();
export const updateMenuItemSchema = z
  .object({
    expectedVersion: version,
    patch: z
      .object({
        name: menuFields.name,
        description: z.string().max(4000),
        priceCents: cents,
        available: z.boolean(),
      })
      .strict()
      .partial()
      .refine((p) => Object.keys(p).length > 0, 'Supply at least one field'),
  })
  .strict();
export const customerSchema = customerSelectSchema;
export const createCustomerSchema = customerInsertSchema
  .pick({ name: true, email: true })
  .extend({
    name: z.string().trim().min(1).max(200),
    email: z.string().email().max(320),
  })
  .strict();
export const quoteInputSchema = z
  .object({
    customerId: id,
    fulfillment: z.enum(['pickup', 'delivery']),
    items: z
      .array(
        z
          .object({
            menuItemId: id,
            quantity: z.number().int().min(1).max(100),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(
    (v) => new Set(v.items.map((i) => i.menuItemId)).size === v.items.length,
    'Duplicate menu item IDs are not permitted',
  );
export const submitOrderSchema = z
  .object({ quoteId: id, idempotencyKey: z.string().min(1).max(200) })
  .strict();
export const orderActions = [
  'accept',
  'reject',
  'cancel',
  'start_preparing',
  'mark_ready',
  'complete',
] as const;
export const orderActionSchema = z
  .object({ expectedVersion: version, action: z.enum(orderActions) })
  .strict();
export const orderActionInputSchema = orderActionSchema;
const snapshotItemSchema = z.object({
  menuItemId: id,
  quantity: z.number().int().positive(),
  name: z.string(),
  unitPriceCents: cents,
  lineTotalCents: cents,
});
const snapshotShape = {
  customerId: id,
  fulfillment: z.enum(['pickup', 'delivery']),
  items: z.array(snapshotItemSchema),
  subtotalCents: cents,
  deliveryFeeCents: cents,
  totalCents: cents,
  fulfillmentAt: z.string().datetime(),
};
export const quoteSchema = z.object({
  id,
  restaurantId: id,
  ...snapshotShape,
  createdAt: z.string().datetime(),
});
export const orderSchema = z.object({
  id,
  restaurantId: id,
  quoteId: id,
  idempotencyKey: z.string(),
  ...snapshotShape,
  status: z.enum([
    'pending',
    'accepted',
    'preparing',
    'ready',
    'completed',
    'cancelled',
    'rejected',
  ]),
  version,
  createdAt: z.string().datetime(),
});
export const historySchema = z.object({
  id,
  restaurantId: id,
  orderId: id,
  action: z.string(),
  fromStatus: orderSchema.shape.status.nullable(),
  toStatus: orderSchema.shape.status,
  version,
  occurredAt: z.string().datetime(),
});
export const orderDetailSchema = orderSchema.extend({
  history: z.array(historySchema),
});
export const blockerSchema = z.object({
  code: z.string(),
  message: z.string(),
});
export const eligibilitySchema = z.object({
  eligible: z.boolean(),
  blockers: z.array(blockerSchema),
  fulfillmentAt: z.string().datetime(),
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;
export type OrderStatus = z.infer<typeof orderSchema>['status'];
