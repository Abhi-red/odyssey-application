import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createDatabase } from '../packages/db/src/index.js';
import { migrateDatabase, seedDatabase } from '../packages/db/src/setup.js';
import { createOrderingService } from '../packages/domain/src/index.js';
import { createAssistantService } from '../packages/assistant/src/index.js';

process.loadEnvFile('.env');
// This explicitly local harness uses the selected project credentials, even when
// the launching shell inherited a different provider key.
const localEnvironment = parseEnv(await readFile('.env', 'utf8'));
for (const name of [
  'AI_PROVIDER',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_MODEL',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
]) {
  if (localEnvironment[name] !== undefined)
    process.env[name] = localEnvironment[name];
}
if (!process.argv.includes('--confirm-demo')) {
  throw new Error(
    'Use pnpm assistant:demo --confirm-demo to explicitly confirm only the checked fixture operations in the isolated test database.',
  );
}
const provider = process.env.AI_PROVIDER?.trim() || 'openai';
if (provider !== 'openai' && provider !== 'anthropic')
  throw new Error('AI_PROVIDER must be openai or anthropic');
const keyName =
  provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
const apiKey = process.env[keyName]?.trim();
if (!apiKey)
  throw new Error(
    `${keyName} is required for this separate real-model evaluation.`,
  );
const model =
  provider === 'anthropic'
    ? process.env.ANTHROPIC_MODEL?.trim() || 'claude-haiku-5-5'
    : process.env.OPENAI_MODEL?.trim() || 'gpt-6.1-terra';
const connectionString = process.env.TEST_DATABASE_URL;
if (!connectionString) throw new Error('TEST_DATABASE_URL is required');
const url = new URL(connectionString);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  url.port !== '54330' ||
  url.pathname !== '/odyssey_test' ||
  connectionString === process.env.DATABASE_URL
) {
  throw new Error(
    'Real-model evaluation requires the isolated local test database',
  );
}
const { pool } = createDatabase(connectionString);
const clock = { now: () => new Date('2026-12-22T12:00:00.000Z') };
const ordering = createOrderingService({ pool, clock });
const assistant = createAssistantService({
  pool,
  clock,
  modelConfig: { provider, apiKey, model },
});
const outputDirectory = 'traces';
const environment = {
  provider:
    provider === 'anthropic'
      ? 'Anthropic Messages API via AI SDK'
      : 'OpenAI Responses API via AI SDK',
  model,
  clock: clock.now().toISOString(),
  database: 'isolated local odyssey_test',
  recordedAt: new Date().toISOString(),
};

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        /authorization|api.?key|token|password/i.test(key)
          ? '[redacted]'
          : sanitize(entry),
      ]),
    );
  if (typeof value === 'string')
    return value.replace(/sk-[A-Za-z0-9_-]{10,}/g, '[redacted]');
  return value;
}
async function record(name: string, content: unknown) {
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(
    `${outputDirectory}/${name}.json`,
    `${JSON.stringify(sanitize({ environment, ...(content as Record<string, unknown>) }), null, 2)}\n`,
  );
  console.log(
    `Saved sanitized genuine-model trace: ${outputDirectory}/${name}.json`,
  );
}

try {
  await migrateDatabase(pool);
  await seedDatabase(pool);
  const scope = await ordering.authenticate('demo-restaurant-one');
  const previous = await ordering.getSettings(scope);
  const openingHours = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      { open: '09:00', close: '22:00' },
    ]),
  );
  await ordering.updateSettings(scope, {
    expectedVersion: previous.version,
    patch: {
      acceptingOrders: true,
      pickupEnabled: true,
      deliveryEnabled: false,
      timezone: 'UTC',
      openingHours,
      preparationTimeMinutes: 10,
      pickupMinimumSubtotalCents: 500,
      deliveryMinimumSubtotalCents: 1500,
      deliveryFeeCents: 100,
      autoAccept: false,
    },
  });

  const diagnosis = await assistant.run(scope, {
    message: "Why can't customers place delivery orders right now?",
  });
  if (diagnosis.status === 'failed' || diagnosis.status === 'limit_reached') {
    await record('provider-failure', {
      request: "Why can't customers place delivery orders right now?",
      result: diagnosis,
      verification:
        'Live provider attempt failed; successful model behavior is not established by this trace.',
    });
    throw new Error(diagnosis.reply);
  }
  assert.equal(
    diagnosis.status,
    'answered',
    'Diagnosis must complete using observed tools',
  );
  assert.ok(
    diagnosis.trace.some(
      (entry) =>
        entry.toolName === 'diagnose_ordering' && entry.status === 'ok',
    ),
    'Diagnosis must inspect current eligibility',
  );
  const diagnosisFacts = diagnosis.trace.find(
    (entry) => entry.toolName === 'diagnose_ordering',
  )?.output as { blockers?: { code: string }[] };
  assert.ok(
    diagnosisFacts.blockers?.some(
      (blocker) => blocker.code === 'DELIVERY_DISABLED',
    ),
  );
  await record('diagnosis', {
    request: "Why can't customers place delivery orders right now?",
    result: diagnosis,
  });

  const before = await ordering.getSettings(scope);
  const mutation = await assistant.run(scope, {
    message:
      'Set the delivery minimum to €20 and the fee to €3.50. Leave pickup unchanged.',
  });
  assert.equal(mutation.status, 'confirmation_required');
  assert.equal(mutation.proposals.length, 1);
  const proposal = mutation.proposals[0]!;
  assert.equal(proposal.type, 'settings');
  assert.ok('patch' in proposal.payload);
  assert.deepEqual(proposal.payload.patch, {
    deliveryMinimumSubtotalCents: 2000,
    deliveryFeeCents: 350,
  });
  assert.deepEqual(
    await ordering.getSettings(scope),
    before,
    'Proposing must not change settings',
  );
  console.log(
    'Operator demo confirms only delivery minimum €20 and fee €3.50; pickup unchanged.',
  );
  const applied = await assistant.confirm(scope, proposal.id, {
    confirmed: true,
  });
  assert.equal(applied.status, 'applied');
  const after = await ordering.getSettings(scope);
  assert.equal(after.deliveryMinimumSubtotalCents, 2000);
  assert.equal(after.deliveryFeeCents, 350);
  assert.equal(
    after.pickupMinimumSubtotalCents,
    before.pickupMinimumSubtotalCents,
  );
  assert.equal(after.pickupEnabled, before.pickupEnabled);
  assert.equal(
    (await assistant.confirm(scope, proposal.id, { confirmed: true })).status,
    'applied',
  );
  await record('confirmed-mutation', {
    request:
      'Set the delivery minimum to €20 and the fee to €3.50. Leave pickup unchanged.',
    result: mutation,
    operatorConfirmation: {
      source: 'explicit --confirm-demo fixture harness',
      exactPayloadChecked: true,
      confirmed: true,
    },
    operation: applied,
    before,
    after,
  });

  const item = await ordering.createMenuItem(scope, {
    name: 'Real-model demo soup',
    priceCents: 1200,
    available: true,
  });
  const customer = await ordering.createCustomer(scope, {
    name: 'Model demo customer',
    email: 'model-demo@example.test',
  });
  const quote = await ordering.createQuote(scope, {
    customerId: customer.id,
    fulfillment: 'pickup',
    items: [{ menuItemId: item.id, quantity: 1 }],
  });
  const order = await ordering.submitOrder(scope, {
    quoteId: quote.id,
    idempotencyKey: `real-model-demo-${crypto.randomUUID()}`,
  });
  const orderRequest = `Inspect order ${order.id} and cancel it.`;
  const orderRun = await assistant.run(scope, { message: orderRequest });
  if (orderRun.status !== 'confirmation_required')
    await record('order-management-incomplete', {
      request: orderRequest,
      result: orderRun,
      verification:
        'This attempt did not produce a cancellation proposal; no cancellation was applied.',
    });
  assert.equal(orderRun.status, 'confirmation_required');
  assert.equal(orderRun.proposals.length, 1);
  const orderProposal = orderRun.proposals[0]!;
  assert.ok('orderId' in orderProposal.payload);
  assert.equal(orderProposal.payload.orderId, order.id);
  assert.equal(orderProposal.payload.action, 'cancel');
  assert.equal((await ordering.getOrder(scope, order.id)).status, 'pending');
  console.log(
    `Operator demo confirms cancellation of fixture order ${order.id}.`,
  );
  const cancelled = await assistant.confirm(scope, orderProposal.id, {
    confirmed: true,
  });
  assert.equal((await ordering.getOrder(scope, order.id)).status, 'cancelled');
  await record('order-management', {
    request: orderRequest,
    result: orderRun,
    operatorConfirmation: {
      source: 'explicit --confirm-demo fixture harness',
      exactPayloadChecked: true,
      confirmed: true,
    },
    operation: cancelled,
  });

  const ambiguous = await assistant.run(scope, {
    message: 'Set the minimum to 20.',
  });
  assert.equal(ambiguous.status, 'clarification');
  assert.equal(ambiguous.proposals.length, 0);
  await record('clarification', {
    request: 'Set the minimum to 20.',
    result: ambiguous,
  });
  console.log(
    `PASS real model ${model}: diagnosis, confirmed settings change, order management and clarification.`,
  );
} finally {
  await pool.end();
}
