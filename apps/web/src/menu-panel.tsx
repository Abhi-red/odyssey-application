import { useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Group,
  NumberInput,
  SimpleGrid,
  Stack,
  Switch,
  TextInput,
  Title,
} from '@mantine/core';
import {
  createMenuItem,
  updateMenuItem,
  type ListMenuItems200Item,
} from '@odyssey/api-client';
import { auth, read, useOperation } from './api';

function MenuItemEditor({
  item,
  token,
  refresh,
}: {
  item: ListMenuItems200Item;
  token: string;
  refresh: () => Promise<void>;
}) {
  const [name, setName] = useState(item.name);
  const [price, setPrice] = useState(item.priceCents);
  const [available, setAvailable] = useState(item.available);
  const operation = useOperation();
  return (
    <Card withBorder>
      <Stack>
        <TextInput
          label="Item name"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <NumberInput
          label="Price (€)"
          value={price / 100}
          min={0}
          decimalScale={2}
          fixedDecimalScale
          onChange={(value) => setPrice(Math.round(Number(value) * 100))}
        />
        <Switch
          label="Available for orders"
          checked={available}
          onChange={(event) => setAvailable(event.currentTarget.checked)}
        />
        {operation.error && <Alert color="red">{operation.error}</Alert>}
        <Button
          variant="light"
          loading={operation.busy}
          onClick={() =>
            void operation.run(async () => {
              await read(
                updateMenuItem(
                  item.id,
                  {
                    expectedVersion: item.version,
                    patch: { name, priceCents: price, available },
                  },
                  auth(token),
                ),
              );
              await refresh();
            })
          }
        >
          Save item
        </Button>
      </Stack>
    </Card>
  );
}

export function MenuPanel({
  items,
  token,
  refresh,
}: {
  items: ListMenuItems200Item[];
  token: string;
  refresh: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const operation = useOperation();
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Menu</Title>
        <Button variant="default" onClick={() => void refresh()}>
          Refresh
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {items.map((item) => (
          <MenuItemEditor
            key={`${item.id}:${item.version}`}
            item={item}
            token={token}
            refresh={refresh}
          />
        ))}
      </SimpleGrid>
      <Card withBorder>
        <Stack>
          <Title order={3}>Add menu item</Title>
          <TextInput
            label="New item name"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <NumberInput
            label="New item price (€)"
            value={price / 100}
            min={0}
            decimalScale={2}
            onChange={(value) => setPrice(Math.round(Number(value) * 100))}
          />
          {operation.error && <Alert color="red">{operation.error}</Alert>}
          <Button
            disabled={!name.trim()}
            loading={operation.busy}
            onClick={() =>
              void operation.run(async () => {
                await read(
                  createMenuItem({ name, priceCents: price }, auth(token)),
                );
                setName('');
                setPrice(0);
                await refresh();
              })
            }
          >
            Add item
          </Button>
        </Stack>
      </Card>
    </Stack>
  );
}
