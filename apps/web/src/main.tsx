import '@mantine/core/styles.css';
import {
  Alert,
  Badge,
  Button,
  Container,
  Group,
  Loader,
  MantineProvider,
  Select,
  Stack,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getHealth,
  getRestaurant,
  getSettings,
  listCustomers,
  listMenuItems,
  listOrders,
} from '@odyssey/api-client';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { auth, read } from './api';
import { SettingsPanel } from './settings-panel';
import { OrdersPanel } from './orders-panel';
import { MenuPanel } from './menu-panel';
import { AssistantPanel } from './assistant-panel';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
const root = document.getElementById('root');
if (!root) throw new Error('Missing root element');

function Dashboard({ token }: { token: string }) {
  const cache = useQueryClient();
  const restaurant = useQuery({
    queryKey: ['restaurant', token],
    queryFn: () => read(getRestaurant(auth(token))),
  });
  const settings = useQuery({
    queryKey: ['settings', token],
    queryFn: () => read(getSettings(auth(token))),
  });
  const orders = useQuery({
    queryKey: ['orders', token],
    queryFn: () => read(listOrders(auth(token))),
  });
  const menu = useQuery({
    queryKey: ['menu', token],
    queryFn: () => read(listMenuItems(auth(token))),
  });
  const customers = useQuery({
    queryKey: ['customers', token],
    queryFn: () => read(listCustomers(auth(token))),
  });
  const requests = [restaurant, settings, orders, menu, customers];
  const failed = requests.find((request) => request.error)?.error;
  async function refresh() {
    await cache.invalidateQueries({
      predicate: (query) => query.queryKey.includes(token),
    });
  }
  if (
    failed &&
    (!restaurant.data ||
      !settings.data ||
      !orders.data ||
      !menu.data ||
      !customers.data)
  )
    return (
      <Alert color="red" title="Could not load restaurant">
        <Stack>
          <Text>{failed.message}</Text>
          <Button variant="light" onClick={() => void refresh()}>
            Retry
          </Button>
        </Stack>
      </Alert>
    );
  if (
    !restaurant.data ||
    !settings.data ||
    !orders.data ||
    !menu.data ||
    !customers.data
  )
    return (
      <Group>
        <Loader size="sm" />
        <Text>Loading restaurant…</Text>
      </Group>
    );
  return (
    <Stack gap="lg">
      {failed && (
        <Alert color="red" title="Could not refresh restaurant">
          <Stack>
            <Text>
              {failed.message} Showing the last loaded data; refresh before
              making further changes.
            </Text>
            <Button variant="light" onClick={() => void refresh()}>
              Retry refresh
            </Button>
          </Stack>
        </Alert>
      )}
      <Group justify="space-between">
        <div>
          <Title order={2}>{restaurant.data.name}</Title>
          <Text size="sm" c="dimmed">
            {settings.data.timezone} · Prices in EUR
          </Text>
        </div>
        <Badge
          color={settings.data.acceptingOrders ? 'teal' : 'gray'}
          variant="light"
        >
          {settings.data.acceptingOrders
            ? 'Accepting orders'
            : 'Ordering paused'}
        </Badge>
      </Group>
      <Tabs defaultValue="orders">
        <Tabs.List mb="lg">
          <Tabs.Tab value="orders">Orders</Tabs.Tab>
          <Tabs.Tab value="settings">Settings</Tabs.Tab>
          <Tabs.Tab value="menu">Menu</Tabs.Tab>
          <Tabs.Tab value="assistant">Assistant</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="orders">
          <OrdersPanel
            orders={orders.data}
            items={menu.data}
            customers={customers.data}
            token={token}
            timezone={settings.data.timezone}
            refresh={refresh}
          />
        </Tabs.Panel>
        <Tabs.Panel value="settings">
          <SettingsPanel
            key={settings.data.version}
            initial={settings.data}
            token={token}
            refresh={refresh}
          />
        </Tabs.Panel>
        <Tabs.Panel value="menu">
          <MenuPanel items={menu.data} token={token} refresh={refresh} />
        </Tabs.Panel>
        <Tabs.Panel value="assistant">
          <AssistantPanel token={token} refresh={refresh} />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function App() {
  const [token, setToken] = useState('demo-restaurant-one');
  const health = useQuery({
    queryKey: ['api-health'],
    queryFn: () => read(getHealth()),
  });
  return (
    <Container size="lg" py="xl">
      <Stack gap="xl">
        <Group justify="space-between" align="start">
          <div>
            <Title order={1}>Odyssey operations</Title>
            <Text c="dimmed" size="sm" role="status">
              API:{' '}
              {health.isPending
                ? 'Checking…'
                : health.isError
                  ? 'Unavailable'
                  : 'Ready'}
            </Text>
          </div>
          <Select
            label="Demo restaurant"
            description="Each selection uses its own restaurant bearer token."
            w={300}
            value={token}
            allowDeselect={false}
            data={[
              { value: 'demo-restaurant-one', label: 'Odyssey Kitchen' },
              { value: 'demo-restaurant-two', label: 'Harbour Bowl' },
            ]}
            onChange={(value) => {
              if (value) setToken(value);
            }}
          />
        </Group>
        <Dashboard key={token} token={token} />
      </Stack>
    </Container>
  );
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={{ primaryColor: 'teal' }}>
        <App />
      </MantineProvider>
    </QueryClientProvider>
  </StrictMode>,
);
