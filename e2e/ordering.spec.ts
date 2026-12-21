import { expect, test } from '@playwright/test';

type Settings = { version: number; deliveryFeeCents: number };
type Order = {
  id: string;
  status: string;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  items: {
    menuItemId: string;
    name: string;
    unitPriceCents: number;
    quantity: number;
  }[];
  history: { action: string; toStatus: string }[];
};

test('operator settings, quoted order, lifecycle and historical snapshots remain tenant-scoped', async ({
  page,
  request,
}) => {
  // The dedicated smoke Worker is configured by Playwright global setup against
  // the guarded test DB. Never point this fixture at the development API port.
  const apiOrigin = 'http://127.0.0.1:8788';
  async function api<T>(
    path: string,
    method = 'GET',
    data?: unknown,
  ): Promise<T> {
    const response = await request.fetch(`${apiOrigin}${path}`, {
      method,
      headers: { authorization: 'Bearer demo-restaurant-one' },
      ...(data === undefined ? {} : { data }),
    });
    expect(response.ok(), `${method} ${path} fixture/read request`).toBe(true);
    return response.json() as Promise<T>;
  }
  const initial = await api<Settings>('/api/settings');
  // Keep the real browser workflow away from either opening boundary, including
  // when CI runs at midnight. Domain boundary cases use a fixed clock elsewhere.
  const hour = new Date().getUTCHours();
  const utcTime = (offset: number) =>
    `${String((hour + offset + 24) % 24).padStart(2, '0')}:00`;
  const window = { open: utcTime(-1), close: utcTime(2) };
  const openingHours = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      window,
    ]),
  );
  await api('/api/settings', 'PATCH', {
    expectedVersion: initial.version,
    patch: {
      timezone: 'UTC',
      openingHours,
      preparationTimeMinutes: 0,
      acceptingOrders: true,
      pickupEnabled: true,
      deliveryEnabled: true,
      pickupMinimumSubtotalCents: 0,
      deliveryMinimumSubtotalCents: 0,
      deliveryFeeCents: 350,
      autoAccept: false,
    },
  });
  const suffix = crypto.randomUUID();
  const itemName = `Browser soup ${suffix}`;
  const customerName = `Browser customer ${suffix}`;
  const item = await api<{ id: string }>('/api/menu', 'POST', {
    name: itemName,
    priceCents: 1250,
    available: true,
  });
  await api('/api/customers', 'POST', {
    name: customerName,
    email: `browser-${suffix}@example.test`,
  });

  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Odyssey Kitchen', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Refresh orders', exact: true }),
  ).toBeEnabled();

  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Delivery fee (€)', { exact: true }).fill('4.25');
  await page
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect
    .poll(async () => (await api<Settings>('/api/settings')).deliveryFeeCents)
    .toBe(425);

  await page.getByRole('tab', { name: 'Orders', exact: true }).click();
  await page.getByRole('combobox', { name: 'Customer', exact: true }).click();
  await page.getByRole('option', { name: customerName, exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Fulfillment', exact: true })
    .click();
  await page.getByRole('option', { name: 'Delivery', exact: true }).click();
  await page.getByLabel(`Quantity ${itemName}`, { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Get quote', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Review quote', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Total €16.75', { exact: true })).toBeVisible();
  const submitted = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/orders' &&
      response.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: 'Submit reviewed quote', exact: true })
    .click();
  const submittedResponse = await submitted;
  expect(submittedResponse.status()).toBe(201);
  const created: Order = await submittedResponse.json();
  const shortId = created.id.slice(0, 8);
  const detailHeading = page.getByRole('heading', {
    name: `Order ${shortId}`,
    exact: true,
  });
  await expect(detailHeading).toBeVisible();
  await page.getByRole('button', { name: 'accept', exact: true }).click();
  await expect
    .poll(async () => (await api<Order>(`/api/orders/${created.id}`)).status)
    .toBe('accepted');
  await expect(page.getByText(/· accept → accepted$/)).toBeVisible();
  const historical = await api<Order>(`/api/orders/${created.id}`);
  expect(historical).toMatchObject({
    subtotalCents: 1250,
    deliveryFeeCents: 425,
    totalCents: 1675,
  });
  expect(historical.items).toEqual([
    expect.objectContaining({
      menuItemId: item.id,
      name: itemName,
      unitPriceCents: 1250,
      quantity: 1,
    }),
  ]);
  expect(
    historical.history.map(({ action, toStatus }) => ({ action, toStatus })),
  ).toEqual([
    { action: 'created', toStatus: 'pending' },
    { action: 'accept', toStatus: 'accepted' },
  ]);

  await page.getByRole('tab', { name: 'Menu', exact: true }).click();
  const editor = page
    .locator('.mantine-Card-root')
    .filter({ has: page.locator(`input[value="${itemName}"]`) });
  await editor.getByLabel('Price (€)', { exact: true }).fill('19.99');
  await editor.getByRole('button', { name: 'Save item', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await api<{ id: string; priceCents: number }[]>('/api/menu')).find(
          (entry) => entry.id === item.id,
        )?.priceCents,
    )
    .toBe(1999);
  await page.getByRole('tab', { name: 'Orders', exact: true }).click();
  await expect(detailHeading).toBeVisible();
  await expect(
    page.getByText(`1 × ${itemName} · €12.50`, { exact: true }),
  ).toBeVisible();
  expect(await api<Order>(`/api/orders/${created.id}`)).toEqual(historical);

  await page
    .getByRole('combobox', { name: 'Demo restaurant', exact: true })
    .click();
  await page.getByRole('option', { name: 'Harbour Bowl', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Harbour Bowl', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true }),
  ).toBeVisible();
  await expect(detailHeading).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: shortId })).toHaveCount(
    0,
  );
  await expect(
    page.getByLabel(`Quantity ${itemName}`, { exact: true }),
  ).toHaveCount(0);
});
