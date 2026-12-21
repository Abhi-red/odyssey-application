import '@mantine/core/styles.css';
import { MantineProvider, Container, Stack, Text, Title } from '@mantine/core';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { getHealth } from '@odyssey/api-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const queryClient = new QueryClient();
const root = document.getElementById('root');
if (!root) throw new Error('Missing root element');

function App() {
  const health = useQuery({
    queryKey: ['api-health'],
    queryFn: async ({ signal }) => {
      const response = await getHealth({ signal });
      if (response.status !== 200 || response.data.status !== 'ok') {
        throw new Error('API unavailable');
      }
      return response.data;
    },
    retry: false,
  });

  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={1}>Odyssey operations</Title>
        <Text c="dimmed">
          The application workspace is ready. Settings, orders, and assistant
          features will be added in the implementation phase.
        </Text>
        <Text role="status">
          API:{' '}
          {health.isPending
            ? 'Checking…'
            : health.isError
              ? 'Unavailable'
              : 'Ready'}
        </Text>
      </Stack>
    </Container>
  );
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MantineProvider>
        <App />
      </MantineProvider>
    </QueryClientProvider>
  </StrictMode>,
);
