import { expect, test } from '@playwright/test';

test('two operators see a settings conflict and explicitly refresh before retrying', async ({
  page,
  context,
  request,
}) => {
  const origin = 'http://127.0.0.1:8788';
  const headers = { authorization: 'Bearer demo-restaurant-one' };
  async function settings(): Promise<{
    version: number;
    deliveryFeeCents: number;
  }> {
    const response = await request.get(`${origin}/api/settings`, { headers });
    expect(response.status()).toBe(200);
    return response.json();
  }
  const before = await settings();
  const peer = await context.newPage();
  for (const operator of [page, peer]) {
    await operator.goto('/');
    await operator.getByRole('tab', { name: 'Settings', exact: true }).click();
    await expect(
      operator.getByText(`Observed version ${before.version}`, { exact: true }),
    ).toBeVisible();
  }
  await page.getByLabel('Delivery fee (€)', { exact: true }).fill('6.11');
  await peer.getByLabel('Delivery fee (€)', { exact: true }).fill('7.22');
  await page
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect
    .poll(settings)
    .toMatchObject({ version: before.version + 1, deliveryFeeCents: 611 });

  const rejected = peer.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/settings' &&
      response.request().method() === 'PATCH',
  );
  await peer
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  expect((await rejected).status()).toBe(409);
  await expect(peer.getByRole('alert')).toContainText('VERSION_CONFLICT');
  await expect(peer.getByRole('alert')).toContainText('refresh and review');
  expect(await settings()).toMatchObject({
    version: before.version + 1,
    deliveryFeeCents: 611,
  });
  // A conflict preserves the losing draft until the operator deliberately refreshes.
  await expect(
    peer.getByLabel('Delivery fee (€)', { exact: true }),
  ).toHaveValue('7.22');
  await peer.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(
    peer.getByText(`Observed version ${before.version + 1}`, { exact: true }),
  ).toBeVisible();
  await expect(
    peer.getByLabel('Delivery fee (€)', { exact: true }),
  ).toHaveValue('6.11');
  await peer.getByLabel('Delivery fee (€)', { exact: true }).fill('7.22');
  await peer
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect
    .poll(settings)
    .toMatchObject({ version: before.version + 2, deliveryFeeCents: 722 });
  await peer.close();
});
