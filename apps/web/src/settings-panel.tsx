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
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { updateSettings, type GetSettings200 } from '@odyssey/api-client';
import { auth, read, useOperation } from './api';

const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export function SettingsPanel({
  initial,
  token,
  refresh,
}: {
  initial: GetSettings200;
  token: string;
  refresh: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const operation = useOperation();
  function field<Key extends keyof GetSettings200>(
    key: Key,
    value: GetSettings200[Key],
  ) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }
  return (
    <Stack>
      <Group justify="space-between">
        <div>
          <Title order={2}>Ordering settings</Title>
          <Text c="dimmed" size="sm">
            Changes apply to new submissions. Existing orders remain manageable.
          </Text>
        </div>
        <Button variant="default" onClick={() => void refresh()}>
          Refresh
        </Button>
      </Group>
      {operation.error && (
        <Alert color="red" title="Settings were not saved">
          {operation.error} Refresh to review the latest state if another
          operator changed it.
        </Alert>
      )}
      {operation.success && <Alert color="green">{operation.success}</Alert>}
      <Card withBorder>
        <Stack>
          <Title order={3}>Availability</Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {(
              [
                ['acceptingOrders', 'Accept new orders'],
                ['pickupEnabled', 'Enable pickup'],
                ['deliveryEnabled', 'Enable delivery'],
                ['autoAccept', 'Automatically accept new orders'],
              ] as const
            ).map(([key, label]) => (
              <Switch
                key={key}
                label={label}
                checked={draft[key]}
                onChange={(event) => field(key, event.currentTarget.checked)}
              />
            ))}
            <TextInput
              label="Restaurant timezone"
              description="IANA name, for example Europe/Berlin"
              value={draft.timezone}
              onChange={(event) => field('timezone', event.currentTarget.value)}
            />
            <NumberInput
              label="Preparation time (minutes)"
              min={0}
              max={1440}
              decimalScale={0}
              value={draft.preparationTimeMinutes}
              onChange={(value) =>
                field('preparationTimeMinutes', Number(value))
              }
            />
          </SimpleGrid>
        </Stack>
      </Card>
      <Card withBorder>
        <Stack>
          <Title order={3}>Minimums and delivery fee</Title>
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            {(
              [
                ['pickupMinimumSubtotalCents', 'Pickup minimum (€)'],
                ['deliveryMinimumSubtotalCents', 'Delivery minimum (€)'],
                ['deliveryFeeCents', 'Delivery fee (€)'],
              ] as const
            ).map(([key, label]) => (
              <NumberInput
                key={key}
                label={label}
                min={0}
                decimalScale={2}
                fixedDecimalScale
                value={draft[key] / 100}
                onChange={(value) =>
                  field(key, Math.round(Number(value) * 100))
                }
              />
            ))}
          </SimpleGrid>
          <Text size="sm" c="dimmed">
            Minimums apply to item subtotals. The delivery fee applies only to
            delivery.
          </Text>
        </Stack>
      </Card>
      <Card withBorder>
        <Stack>
          <Title order={3}>Weekly opening hours</Title>
          <Text c="dimmed" size="sm">
            Times use the restaurant timezone. A closing time before opening
            continues into the next day.
          </Text>
          {days.map((day) => {
            const window = draft.openingHours[day];
            return (
              <Group key={day} align="end">
                <Switch
                  label={day.toUpperCase()}
                  checked={window !== null}
                  w={90}
                  onChange={(event) =>
                    field('openingHours', {
                      ...draft.openingHours,
                      [day]: event.currentTarget.checked
                        ? { open: '09:00', close: '22:00' }
                        : null,
                    })
                  }
                />
                <TextInput
                  type="time"
                  label={`${day.toUpperCase()} opens`}
                  disabled={!window}
                  value={window?.open ?? ''}
                  onChange={(event) => {
                    if (window)
                      field('openingHours', {
                        ...draft.openingHours,
                        [day]: { ...window, open: event.currentTarget.value },
                      });
                  }}
                />
                <TextInput
                  type="time"
                  label={`${day.toUpperCase()} closes`}
                  disabled={!window}
                  value={window?.close ?? ''}
                  onChange={(event) => {
                    if (window)
                      field('openingHours', {
                        ...draft.openingHours,
                        [day]: { ...window, close: event.currentTarget.value },
                      });
                  }}
                />
              </Group>
            );
          })}
        </Stack>
      </Card>
      <Group>
        <Button
          loading={operation.busy}
          onClick={() =>
            void operation.run(async () => {
              const { version, ...patch } = draft;
              await read(
                updateSettings(
                  { expectedVersion: version, patch },
                  auth(token),
                ),
              );
              await refresh();
              operation.setSuccess('Ordering settings saved.');
            })
          }
        >
          Save settings
        </Button>
        <Text c="dimmed" size="sm">
          Observed version {initial.version}
        </Text>
      </Group>
    </Stack>
  );
}
