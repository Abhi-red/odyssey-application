import { expect, test } from '@playwright/test';
import { orderingDatabase } from '../tests/helpers/ordering-database.js';
import { seedAssistantBrowserProposal } from './assistant-fixtures.js';

test('operator explicitly confirms an exact stored proposal and replay returns one persisted outcome', async ({
  page,
  request,
}) => {
  // Create the ten-minute proposal immediately before this test, rather than
  // before potentially slow browser/server startup. Production expiry is intact.
  const { pool } = orderingDatabase();
  try {
    await seedAssistantBrowserProposal(pool);
  } finally {
    await pool.end();
  }
  // This verifies the real UI/API/database confirmation path, not model output.
  const origin = 'http://127.0.0.1:8788';
  const headers = { authorization: 'Bearer demo-restaurant-two' };
  const settingsResponse = await request.get(`${origin}/api/settings`, {
    headers,
  });
  expect(settingsResponse.status()).toBe(200);
  const before: { version: number; deliveryFeeCents: number } =
    await settingsResponse.json();
  expect(before.deliveryFeeCents).toBe(500);
  const proposalsResponse = await request.get(
    `${origin}/api/assistant/proposals`,
    { headers },
  );
  expect(proposalsResponse.status()).toBe(200);
  const proposals: {
    id: string;
    status: string;
    expiresAt: string;
    payload: { expectedVersion: number; patch?: { deliveryFeeCents?: number } };
  }[] = await proposalsResponse.json();
  const pending = proposals.filter(
    (proposal) =>
      proposal.status === 'pending' &&
      proposal.payload.patch?.deliveryFeeCents === 777 &&
      Date.parse(proposal.expiresAt) > Date.now(),
  );
  expect(pending).toHaveLength(1);
  const proposal = pending[0]!;
  expect(proposal.payload).toEqual({
    expectedVersion: before.version,
    patch: { deliveryFeeCents: 777 },
  });

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Odyssey Kitchen', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Demo restaurant', exact: true })
    .click();
  await page.getByRole('option', { name: 'Harbour Bowl', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Harbour Bowl', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
  const card = page.getByTestId(`proposal-${proposal.id}`);
  await expect(
    card.getByRole('heading', { name: 'Review settings change', exact: true }),
  ).toBeVisible();
  const feeRow = card.getByRole('row').filter({ hasText: 'Delivery fee' });
  await expect(feeRow).toContainText('€5.00');
  await expect(feeRow).toContainText('€7.77');
  const stillUnconfirmed = await request.get(`${origin}/api/settings`, {
    headers,
  });
  expect(await stillUnconfirmed.json()).toEqual(before);
  const confirmationResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        `/api/assistant/proposals/${proposal.id}/confirm` &&
      response.request().method() === 'POST',
  );
  await card
    .getByRole('button', { name: 'Confirm and apply', exact: true })
    .click();
  const confirmation = await confirmationResponse;
  expect(confirmation.status()).toBe(200);
  const applied: { status: string; outcome: unknown } =
    await confirmation.json();
  expect(applied.status).toBe('applied');
  expect(applied.outcome).not.toBeNull();
  await expect(
    card.getByText(
      'Applied successfully. Repeated confirmation returns this operation’s saved result.',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    card.getByRole('button', { name: 'Confirm and apply', exact: true }),
  ).toHaveCount(0);
  const afterResponse = await request.get(`${origin}/api/settings`, {
    headers,
  });
  expect(afterResponse.status()).toBe(200);
  const after: unknown = await afterResponse.json();
  expect(after).toEqual({
    ...before,
    deliveryFeeCents: 777,
    version: before.version + 1,
  });
  const replay = await request.post(
    `${origin}/api/assistant/proposals/${proposal.id}/confirm`,
    { headers, data: { confirmed: true } },
  );
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toEqual(applied);
  const afterReplay = await request.get(`${origin}/api/settings`, { headers });
  expect(await afterReplay.json()).toEqual(after);
});

test('missing model configuration is actionable, preserves state and clears on restaurant switch', async ({
  page,
  request,
}) => {
  // Root's smoke Worker explicitly clears model credentials. This exercises the
  // real unavailable-provider path with no simulated model or outbound call.
  const origin = 'http://127.0.0.1:8788';
  const headers = { authorization: 'Bearer demo-restaurant-one' };
  const beforeResponse = await request.get(`${origin}/api/settings`, {
    headers,
  });
  expect(beforeResponse.status()).toBe(200);
  const before: unknown = await beforeResponse.json();
  const proposalsBefore = await request.get(
    `${origin}/api/assistant/proposals`,
    { headers },
  );
  expect(proposalsBefore.status()).toBe(200);
  const existingProposals: unknown = await proposalsBefore.json();

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Odyssey Kitchen', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'AI operations assistant', exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Message to assistant', { exact: true })
    .fill('Why is delivery unavailable?');
  const chat = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/assistant/chat' &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  const unavailable = await chat;
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.json()).toMatchObject({
    error: { code: 'ASSISTANT_NOT_CONFIGURED' },
  });
  const alert = page
    .getByRole('alert')
    .filter({ hasText: 'Assistant unavailable' });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('ASSISTANT_NOT_CONFIGURED');
  await expect(alert).toContainText(/API key|model/i);
  await expect(
    page.getByRole('heading', { name: 'Proposals and outcomes', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Refresh proposals', exact: true })
    .click();
  const after = await request.get(`${origin}/api/settings`, { headers });
  expect(after.status()).toBe(200);
  expect(await after.json()).toEqual(before);
  const proposalsAfter = await request.get(
    `${origin}/api/assistant/proposals`,
    { headers },
  );
  expect(proposalsAfter.status()).toBe(200);
  expect(await proposalsAfter.json()).toEqual(existingProposals);

  await page
    .getByLabel('Message to assistant', { exact: true })
    .fill('Unsent restaurant-specific draft');
  await page
    .getByRole('combobox', { name: 'Demo restaurant', exact: true })
    .click();
  await page.getByRole('option', { name: 'Harbour Bowl', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Harbour Bowl', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
  await expect(
    page.getByLabel('Message to assistant', { exact: true }),
  ).toHaveValue('');
  await expect(
    page.getByRole('alert').filter({ hasText: 'Assistant unavailable' }),
  ).toHaveCount(0);
  await expect(
    page.getByText('Why is delivery unavailable?', { exact: true }),
  ).toHaveCount(0);
});
