import { expect, test } from '@playwright/test';

test('quote and submission keep cart inputs locked until real Worker responses finish', async ({
  page,
  request,
}) => {
  const origin = 'http://127.0.0.1:8788';
  const headers = { authorization: 'Bearer demo-restaurant-one' };
  const initialResponse = await request.get(`${origin}/api/settings`, {
    headers,
  });
  expect(initialResponse.status()).toBe(200);
  const initial: { version: number } = await initialResponse.json();
  const hour = new Date().getUTCHours();
  const time = (offset: number) =>
    `${String((hour + offset + 24) % 24).padStart(2, '0')}:00`;
  const openingHours = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      { open: time(-1), close: time(2) },
    ]),
  );
  const configured = await request.patch(`${origin}/api/settings`, {
    headers,
    data: {
      expectedVersion: initial.version,
      patch: {
        acceptingOrders: true,
        pickupEnabled: true,
        timezone: 'UTC',
        openingHours,
        preparationTimeMinutes: 0,
        pickupMinimumSubtotalCents: 0,
      },
    },
  });
  expect(configured.status()).toBe(200);
  const itemName = `Busy cart ${crypto.randomUUID()}`;
  const itemResponse = await request.post(`${origin}/api/menu`, {
    headers,
    data: { name: itemName, priceCents: 100, available: true },
  });
  expect(itemResponse.status()).toBe(201);
  const item: { id: string } = await itemResponse.json();
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true }),
  ).toBeVisible();
  await page.getByLabel(`Quantity ${itemName}`, { exact: true }).fill('1');

  let releaseQuote = () => {};
  const quoteRelease = new Promise<void>((resolve) => {
    releaseQuote = resolve;
  });
  let quoteArrived: (value: number) => void = () => {};
  const quoteHeld = new Promise<number>((resolve) => {
    quoteArrived = resolve;
  });
  let releaseOrder = () => {};
  const orderRelease = new Promise<void>((resolve) => {
    releaseOrder = resolve;
  });
  let orderArrived: (value: { status: number; id: string }) => void = () => {};
  const orderHeld = new Promise<{ status: number; id: string }>((resolve) => {
    orderArrived = resolve;
  });
  await page.route('**/api/quotes', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const actual = await route.fetch();
    quoteArrived(actual.status());
    await quoteRelease;
    await route.fulfill({ response: actual });
  });
  await page.route('**/api/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const actual = await route.fetch();
    const body: { id: string } = await actual.json();
    orderArrived({ status: actual.status(), id: body.id });
    await orderRelease;
    await route.fulfill({ response: actual });
  });
  async function expectLocked() {
    await expect(
      page.getByRole('combobox', { name: 'Customer', exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole('combobox', { name: 'Fulfillment', exact: true }),
    ).toBeDisabled();
    const quantities = page.getByRole('textbox', { name: /^Quantity / });
    expect(await quantities.count()).toBeGreaterThan(0);
    for (const quantity of await quantities.all())
      await expect(quantity).toBeDisabled();
  }
  try {
    await page.getByRole('button', { name: 'Get quote', exact: true }).click();
    expect(await quoteHeld).toBe(201);
    await expectLocked();
    releaseQuote();
    await expect(
      page.getByRole('heading', { name: 'Review quote', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel(`Quantity ${itemName}`, { exact: true }),
    ).toBeEnabled();
    await page
      .getByRole('button', { name: 'Submit reviewed quote', exact: true })
      .click();
    const submitted = await orderHeld;
    expect(submitted.status).toBe(201);
    await expectLocked();
    releaseOrder();
    await expect(
      page.getByRole('heading', {
        name: `Order ${submitted.id.slice(0, 8)}`,
        exact: true,
      }),
    ).toBeVisible();
    const persisted = await request.get(
      `${origin}/api/orders/${submitted.id}`,
      { headers },
    );
    expect(persisted.status()).toBe(200);
    expect(await persisted.json()).toMatchObject({
      subtotalCents: 100,
      deliveryFeeCents: 0,
      totalCents: 100,
      items: [{ menuItemId: item.id, quantity: 1, unitPriceCents: 100 }],
    });
  } finally {
    releaseQuote();
    releaseOrder();
    await page.unroute('**/api/quotes');
    await page.unroute('**/api/orders');
  }
});
