import { expect, test } from '@playwright/test';
import { createApp } from '../apps/api/src/app.js';
import { orderingDatabase } from '../tests/helpers/ordering-database.js';
import { ScriptedModel, tool } from '../tests/helpers/scripted-model.js';

test('credential-free chat renders real tool traces, clarification and exact proposals while retaining drafts after refresh failure', async ({
  page,
  request,
}) => {
  // Only chat HTTP transport delegates to the actual Node app with an injected
  // scripted model and isolated PostgreSQL. Normal Worker reads/confirmation
  // remain untouched. This verifies UI + real orchestration, not model behavior.
  const { pool } = orderingDatabase();
  const model = new ScriptedModel([
    tool('read_settings', {}),
    { text: 'UNSUPPORTED_MODEL_REPLY: I cancelled an order.' },
    tool('ask_clarification', {
      kind: 'amount',
      question:
        'UNSUPPORTED_MODEL_QUESTION: I cancelled an order. Anything else?',
    }),
    tool('propose_settings', { patch: { deliveryFeeCents: 888 } }),
  ]);
  const app = createApp({ pool, assistantModel: model });
  const origin = 'http://127.0.0.1:8788';
  const headers = { authorization: 'Bearer demo-restaurant-one' };
  async function settings() {
    const response = await request.get(`${origin}/api/settings`, { headers });
    expect(response.status()).toBe(200);
    return response.json() as Promise<{
      version: number;
      deliveryFeeCents: number;
    }>;
  }
  const before = await settings();
  let delegated = 0;
  await page.route('**/api/assistant/chat', async (route) => {
    delegated++;
    const browserRequest = route.request();
    const body = browserRequest.postData();
    const response = await app.request('/api/assistant/chat', {
      method: browserRequest.method(),
      headers: browserRequest.headers(),
      ...(body === null ? {} : { body }),
    });
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  try {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Odyssey Kitchen', exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
    const input = page.getByLabel('Message to assistant', { exact: true });
    await input.fill('Inspect the current settings.');
    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    const factualReply = page.getByText(
      new RegExp(`^Observed settings version ${before.version}:`),
    );
    await expect(factualReply).toBeVisible();
    await expect(factualReply).toContainText(
      `delivery fee ${new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' }).format(before.deliveryFeeCents / 100)}`,
    );
    await expect(factualReply).toContainText(
      'Ordering eligibility was not evaluated.',
    );
    await expect(factualReply).not.toContainText('UNSUPPORTED_MODEL_REPLY');
    const trace = page.locator('details').filter({
      has: page
        .locator('summary')
        .filter({ hasText: 'Tool calls and results (1)' }),
    });
    await trace.locator('summary').click();
    await expect(
      trace.getByText('read_settings · ok', { exact: true }),
    ).toBeVisible();
    await expect(trace.locator('pre')).toContainText(
      `"deliveryFeeCents": ${before.deliveryFeeCents}`,
    );
    expect(await settings()).toEqual(before);

    await input.fill(
      'Keep this unsent draft through a failed background refresh.',
    );
    await page.route('**/api/settings', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'TEST_REFRESH_FAILURE',
              message: 'Fixture refresh unavailable.',
            },
          }),
        });
      } else await route.continue();
    });
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Could not refresh restaurant' }),
    ).toBeVisible();
    await page.getByRole('tab', { name: 'Assistant', exact: true }).click();
    await expect(input).toHaveValue(
      'Keep this unsent draft through a failed background refresh.',
    );
    await expect(factualReply).toBeVisible();
    await page.unroute('**/api/settings');
    await page
      .getByRole('button', { name: 'Retry refresh', exact: true })
      .click();
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Could not refresh restaurant' }),
    ).toHaveCount(0);
    await expect(input).toHaveValue(
      'Keep this unsent draft through a failed background refresh.',
    );

    await input.fill('Change the minimum.');
    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    await expect(
      page.getByText(/^What exact amount in euros should be used.*\?$/),
    ).toBeVisible();
    expect(await settings()).toEqual(before);
    await input.fill('Set only the delivery fee to €8.88.');
    const proposalResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/assistant/chat' &&
        response.request().method() === 'POST',
    );
    await page
      .getByRole('button', { name: 'Send message', exact: true })
      .click();
    const proposed = await proposalResponse;
    expect(proposed.status()).toBe(200);
    const proposedBody: {
      status: string;
      conversationId: string;
      proposals: { id: string }[];
    } = await proposed.json();
    expect(proposedBody.status).toBe('confirmation_required');
    expect(proposedBody.proposals).toHaveLength(1);
    expect(await settings()).toEqual(before);
    const proposalId = proposedBody.proposals[0]!.id;
    const card = page.getByTestId(`proposal-${proposalId}`);
    await expect(
      card.getByRole('row').filter({ hasText: 'Delivery fee' }),
    ).toContainText('€8.88');
    await page.route('**/api/assistant/proposals', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'TEST_REFRESH_FAILURE',
              message: 'Fixture proposal refresh unavailable.',
            },
          }),
        });
      } else await route.continue();
    });
    const appliedResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname ===
          `/api/assistant/proposals/${proposalId}/confirm` &&
        response.request().method() === 'POST',
    );
    await card
      .getByRole('button', { name: 'Confirm and apply', exact: true })
      .click();
    expect((await appliedResponse).status()).toBe(200);
    await expect(
      card.getByText(
        'Applied successfully. Repeated confirmation returns this operation’s saved result.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Refresh incomplete' }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Operation was not confirmed' }),
    ).toHaveCount(0);
    expect(await settings()).toEqual({
      ...before,
      deliveryFeeCents: 888,
      version: before.version + 1,
    });
    await page.unroute('**/api/assistant/proposals');
    await page
      .getByRole('button', { name: 'Refresh proposals', exact: true })
      .click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Refresh incomplete' }),
    ).toHaveCount(0);
    expect(delegated).toBe(3);
    expect(model.calls).toHaveLength(4);
    expect(
      model.calls[2]!.conversationMessages.some(
        (message) =>
          message.role === 'user' &&
          message.content === 'Inspect the current settings.',
      ),
    ).toBe(true);
  } finally {
    await page.unroute('**/api/assistant/chat');
    await page.unroute('**/api/settings');
    await page.unroute('**/api/assistant/proposals');
    await pool.end();
  }
});
