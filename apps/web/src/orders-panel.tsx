import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import {
  actOnOrder,
  createQuote,
  getOrder,
  submitOrder,
  type ActOnOrderBodyAction,
  type CreateQuote201,
  type GetOrder200,
  type ListCustomers200Item,
  type ListMenuItems200Item,
  type ListOrders200Item,
} from '@odyssey/api-client';
import { auth, money, read, useOperation } from './api';

const allowedActions: Record<GetOrder200['status'], ActOnOrderBodyAction[]> = {
  pending: ['accept', 'reject', 'cancel'],
  accepted: ['start_preparing', 'cancel'],
  preparing: ['mark_ready', 'cancel'],
  ready: ['complete', 'cancel'],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function OrdersPanel({
  orders,
  items,
  customers,
  token,
  timezone,
  refresh,
}: {
  orders: ListOrders200Item[];
  items: ListMenuItems200Item[];
  customers: ListCustomers200Item[];
  token: string;
  timezone: string;
  refresh: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ['order', token, selected],
    queryFn: () => read(getOrder(selected!, auth(token))),
    enabled: !!selected,
    retry: false,
  });
  const action = useOperation();
  const current = detail.data;
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Orders</Title>
        <Button
          variant="default"
          onClick={() => {
            void refresh();
            if (selected) void detail.refetch();
          }}
        >
          Refresh orders
        </Button>
      </Group>
      {orders.length === 0 ? (
        <Text c="dimmed">No orders yet.</Text>
      ) : (
        <Table.ScrollContainer minWidth={650}>
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Order</Table.Th>
                <Table.Th>Placed</Table.Th>
                <Table.Th>Fulfillment</Table.Th>
                <Table.Th>Status</Table.Th>
                <Table.Th>Total</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {orders.map((order) => (
                <Table.Tr key={order.id}>
                  <Table.Td>{order.id.slice(0, 8)}</Table.Td>
                  <Table.Td>
                    {new Date(order.createdAt).toLocaleString()}
                  </Table.Td>
                  <Table.Td>{order.fulfillment}</Table.Td>
                  <Table.Td>
                    <Badge variant="light">{order.status}</Badge>
                  </Table.Td>
                  <Table.Td>{money(order.totalCents)}</Table.Td>
                  <Table.Td>
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => setSelected(order.id)}
                    >
                      View order
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {detail.error && <Alert color="red">{detail.error.message}</Alert>}
      {selected && detail.isPending && (
        <Group>
          <Loader size="sm" />
          <Text>Loading order…</Text>
        </Group>
      )}
      {current && (
        <Card withBorder>
          <Stack>
            <Group justify="space-between">
              <Title order={3}>Order {current.id.slice(0, 8)}</Title>
              <Badge>{current.status}</Badge>
            </Group>
            <Text size="sm">
              ASAP fulfillment:{' '}
              {new Date(current.fulfillmentAt).toLocaleString(undefined, {
                timeZone: timezone,
              })}{' '}
              ({timezone})
            </Text>
            {current.items.map((item) => (
              <Group key={item.menuItemId} justify="space-between">
                <Text>
                  {item.quantity} × {item.name} · {money(item.unitPriceCents)}
                </Text>
                <Text>{money(item.lineTotalCents)}</Text>
              </Group>
            ))}
            <Text>
              Subtotal {money(current.subtotalCents)} · Delivery fee{' '}
              {money(current.deliveryFeeCents)} · Total{' '}
              {money(current.totalCents)}
            </Text>
            {action.error && (
              <Alert color="red">
                {action.error} Refresh the order before trying again.
              </Alert>
            )}
            <Group>
              {allowedActions[current.status].map((name) => (
                <Button
                  key={name}
                  color={
                    name === 'cancel' || name === 'reject' ? 'red' : 'teal'
                  }
                  variant="light"
                  loading={action.busy}
                  onClick={() =>
                    void action.run(async () => {
                      await read(
                        actOnOrder(
                          current.id,
                          { action: name, expectedVersion: current.version },
                          auth(token),
                        ),
                      );
                      await detail.refetch();
                      await refresh();
                    })
                  }
                >
                  {name.replaceAll('_', ' ')}
                </Button>
              ))}
            </Group>
            <Title order={4}>History</Title>
            {current.history.map((event) => (
              <Text key={event.id} size="sm">
                {new Date(event.occurredAt).toLocaleString()} ·{' '}
                {event.action.replaceAll('_', ' ')} → {event.toStatus}
              </Text>
            ))}
          </Stack>
        </Card>
      )}
      <OrderComposer
        items={items}
        customers={customers}
        token={token}
        timezone={timezone}
        onCreated={async (id) => {
          setSelected(id);
          await refresh();
        }}
      />
    </Stack>
  );
}

function OrderComposer({
  items,
  customers,
  token,
  timezone,
  onCreated,
}: {
  items: ListMenuItems200Item[];
  customers: ListCustomers200Item[];
  token: string;
  timezone: string;
  onCreated: (id: string) => Promise<void>;
}) {
  const [customer, setCustomer] = useState<string | null>(
    customers[0]?.id ?? null,
  );
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>(
    'pickup',
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<CreateQuote201 | null>(null);
  const [retryKey, setRetryKey] = useState('');
  const operation = useOperation();
  const selectedItems = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
  return (
    <Card withBorder>
      <Stack>
        <Title order={3}>Create an order</Title>
        <Text size="sm" c="dimmed">
          Request a current quote, review it, then submit. Prices and
          eligibility are checked again at submission.
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label="Customer"
            disabled={operation.busy}
            allowDeselect={false}
            data={customers.map((value) => ({
              value: value.id,
              label: value.name,
            }))}
            value={customer}
            onChange={(value) => {
              setCustomer(value);
              setQuote(null);
            }}
          />
          <Select
            label="Fulfillment"
            disabled={operation.busy}
            allowDeselect={false}
            value={fulfillment}
            data={[
              { value: 'pickup', label: 'Pickup' },
              { value: 'delivery', label: 'Delivery' },
            ]}
            onChange={(value) => {
              if (value === 'pickup' || value === 'delivery') {
                setFulfillment(value);
                setQuote(null);
              }
            }}
          />
        </SimpleGrid>
        {items.map((item) => (
          <Group key={item.id} justify="space-between">
            <Text>
              {item.name} · {money(item.priceCents)}{' '}
              {!item.available && '(unavailable)'}
            </Text>
            <NumberInput
              aria-label={`Quantity ${item.name}`}
              w={100}
              min={0}
              max={100}
              decimalScale={0}
              disabled={operation.busy || !item.available}
              value={quantities[item.id] ?? 0}
              onChange={(value) => {
                setQuantities((previous) => ({
                  ...previous,
                  [item.id]: Number(value),
                }));
                setQuote(null);
              }}
            />
          </Group>
        ))}
        {operation.error && <Alert color="red">{operation.error}</Alert>}
        {operation.success && <Alert color="green">{operation.success}</Alert>}
        <Button
          variant="light"
          disabled={!customer || !selectedItems.length}
          loading={operation.busy}
          onClick={() =>
            void operation.run(async () => {
              const fresh = await read(
                createQuote(
                  { customerId: customer!, fulfillment, items: selectedItems },
                  auth(token),
                ),
              );
              setQuote(fresh);
              setRetryKey(crypto.randomUUID());
            })
          }
        >
          Get quote
        </Button>
        {quote && (
          <Card bg="gray.0">
            <Stack gap="xs">
              <Title order={4}>Review quote</Title>
              {quote.items.map((item) => (
                <Text key={item.menuItemId} size="sm">
                  {item.quantity} × {item.name}: {money(item.lineTotalCents)}
                </Text>
              ))}
              <Text>
                Subtotal {money(quote.subtotalCents)} · Fee{' '}
                {money(quote.deliveryFeeCents)}
              </Text>
              <Text fw={700}>Total {money(quote.totalCents)}</Text>
              <Text size="sm">
                Fulfillment:{' '}
                {new Date(quote.fulfillmentAt).toLocaleString(undefined, {
                  timeZone: timezone,
                })}{' '}
                ({timezone})
              </Text>
              <Button
                loading={operation.busy}
                onClick={() =>
                  void operation.run(async () => {
                    const created = await read(
                      submitOrder(
                        { quoteId: quote.id, idempotencyKey: retryKey },
                        auth(token),
                      ),
                    );
                    await onCreated(created.id);
                    setQuote(null);
                    setQuantities({});
                    operation.setSuccess(
                      `Order ${created.id.slice(0, 8)} created.`,
                    );
                  })
                }
              >
                Submit reviewed quote
              </Button>
            </Stack>
          </Card>
        )}
      </Stack>
    </Card>
  );
}
