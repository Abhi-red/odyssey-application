import { z } from 'zod';
import {
  settingsSchema,
  menuItemSchema,
  orderSchema,
  orderDetailSchema,
} from '@odyssey/domain';
import type { TraceEntry } from './schemas';

export const clarificationKinds = [
  'fulfillment',
  'amount',
  'currency',
  'order',
  'settings',
  'request',
] as const;
export function clarificationQuestion(
  kind: (typeof clarificationKinds)[number] = 'request',
): string {
  const questions = {
    fulfillment: 'Should this apply to pickup or delivery?',
    amount: 'What exact amount in euros should be used, and for which setting?',
    currency: 'This restaurant uses EUR. What amount in euros do you intend?',
    order: 'Which order ID and action do you intend?',
    settings:
      'Which settings should change, and what exact values should they have?',
    request:
      'Please specify the setting or order, fulfillment method if relevant, and the exact value or action you intend.',
  };
  return questions[kind];
}
const blockers: Record<string, string> = {
  ORDERING_DISABLED: 'New ordering is disabled.',
  PICKUP_DISABLED: 'Pickup is disabled.',
  DELIVERY_DISABLED: 'Delivery is disabled.',
  CLOSED: 'ASAP fulfillment falls outside opening hours.',
  NO_AVAILABLE_ITEMS: 'No menu items are available.',
  ITEM_UNAVAILABLE: 'At least one selected item is unavailable.',
  MINIMUM_NOT_MET: 'The cart subtotal does not meet the required minimum.',
};
const diagnostic = z.object({
  blockers: z.array(
    z.object({
      code: z.enum([
        'ORDERING_DISABLED',
        'PICKUP_DISABLED',
        'DELIVERY_DISABLED',
        'CLOSED',
        'NO_AVAILABLE_ITEMS',
        'ITEM_UNAVAILABLE',
        'MINIMUM_NOT_MET',
      ]),
    }),
  ),
  fulfillmentAt: z.string().datetime(),
  eligible: z.boolean().optional(),
  fulfillment: z.enum(['pickup', 'delivery']).optional(),
  settings: settingsSchema.optional(),
});
const eur = (cents: number) =>
  new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
export const EVIDENCE_REQUIRED_REPLY =
  'Current restaurant evidence is required before answering. Ask for a scoped settings, menu, order read or ordering diagnosis. No business change was applied by this chat.';
export function formatCurrentRunReply(trace: TraceEntry[]): {
  reply: string;
  status: 'answered' | 'failed';
} {
  const observed = trace.filter((entry) => entry.status === 'ok');
  const summaries: string[] = [];
  for (const entry of observed) {
    if (entry.toolName === 'diagnose_ordering') {
      const result = diagnostic.safeParse(entry.output);
      if (!result.success) continue;
      const data = result.data;
      const facts = data.blockers.length
        ? data.blockers.map((blocker) => blockers[blocker.code]).join(' ')
        : data.eligible === true
          ? 'The supplied cart is eligible at the observed time.'
          : 'No general fulfillment blockers were observed.';
      const caveat =
        data.eligible === undefined
          ? 'No cart was supplied: quantities, selected-item availability and minimum subtotal eligibility remain unknown.'
          : '';
      const minimums = data.settings
        ? ` Pickup minimum: ${eur(data.settings.pickupMinimumSubtotalCents)}; delivery minimum: ${eur(data.settings.deliveryMinimumSubtotalCents)}; delivery fee: ${eur(data.settings.deliveryFeeCents)}.`
        : '';
      summaries.push(
        `Ordering diagnosis${data.fulfillment ? ` for ${data.fulfillment}` : ''}: ${facts} Fulfillment evaluated at ${data.fulfillmentAt}. ${caveat}${minimums}`,
      );
    } else if (entry.toolName === 'read_settings') {
      const result = settingsSchema.safeParse(entry.output);
      if (!result.success) continue;
      const s = result.data;
      summaries.push(
        `Observed settings version ${s.version}: accepting orders ${s.acceptingOrders}; pickup enabled ${s.pickupEnabled}; delivery enabled ${s.deliveryEnabled}; auto-accept ${s.autoAccept}; timezone ${s.timezone}; preparation ${s.preparationTimeMinutes} minutes; pickup minimum ${eur(s.pickupMinimumSubtotalCents)}; delivery minimum ${eur(s.deliveryMinimumSubtotalCents)}; delivery fee ${eur(s.deliveryFeeCents)}. Weekly hours: ${JSON.stringify(s.openingHours)}.`,
      );
    } else if (entry.toolName === 'read_menu') {
      const result = z.array(menuItemSchema).safeParse(entry.output);
      if (!result.success) continue;
      summaries.push(
        `Observed ${result.data.length} menu items (${result.data.filter((item) => item.available).length} available). ${result.data
          .slice(0, 20)
          .map(
            (item) =>
              `Item ${item.id}: ${eur(item.priceCents)}, available ${item.available}.`,
          )
          .join(
            ' ',
          )}${result.data.length > 20 ? ' Additional items are in the tool result.' : ''}`,
      );
    } else if (entry.toolName === 'get_order') {
      const result = orderDetailSchema.safeParse(entry.output);
      if (!result.success) continue;
      const order = result.data;
      summaries.push(
        `Observed order ${order.id}: status ${order.status}, version ${order.version}, ${order.fulfillment}, total ${eur(order.totalCents)}, ${order.history.length} history events.`,
      );
    } else if (entry.toolName === 'list_orders') {
      const result = z.array(orderSchema).safeParse(entry.output);
      if (!result.success) continue;
      summaries.push(
        `Observed ${result.data.length} orders. ${result.data
          .slice(0, 20)
          .map(
            (order) =>
              `Order ${order.id}: observed status ${order.status}, version ${order.version}, total ${eur(order.totalCents)}.`,
          )
          .join(
            ' ',
          )}${result.data.length > 20 ? ' Additional orders are in the tool result.' : ''}`,
      );
    }
  }
  if (!summaries.length)
    return { reply: EVIDENCE_REQUIRED_REPLY, status: 'failed' };
  const diagnosis = observed.some(
    (entry) =>
      entry.toolName === 'diagnose_ordering' &&
      diagnostic.safeParse(entry.output).success,
  );
  return {
    reply: `${summaries.join('\n\n')}${diagnosis ? '' : '\n\nOrdering eligibility was not evaluated.'}\n\nThese are observed facts. This chat has not applied a business mutation.`,
    status: 'answered',
  };
}
