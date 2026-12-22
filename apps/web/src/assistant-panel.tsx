import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  ScrollArea,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import {
  assistantChat,
  listAssistantProposals,
  confirmAssistantProposal,
  rejectAssistantProposal,
  type AssistantChat200,
  type ListAssistantProposals200Item,
} from '@odyssey/api-client';
import { auth, money, read, useOperation } from './api';

const labels: Record<string, string> = {
  acceptingOrders: 'Accepting orders',
  pickupEnabled: 'Pickup enabled',
  deliveryEnabled: 'Delivery enabled',
  autoAccept: 'Auto-accept',
  timezone: 'Restaurant timezone',
  openingHours: 'Weekly opening hours',
  preparationTimeMinutes: 'Preparation time (minutes)',
  pickupMinimumSubtotalCents: 'Pickup minimum',
  deliveryMinimumSubtotalCents: 'Delivery minimum',
  deliveryFeeCents: 'Delivery fee',
  orderId: 'Order',
  status: 'Status',
  action: 'Action',
  version: 'Observed version',
};

function fields(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function display(key: string, value: unknown) {
  if (value === undefined) return '—';
  if (key.endsWith('Cents') && typeof value === 'number') return money(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number')
    return String(value).replaceAll('_', ' ');
  return JSON.stringify(value);
}

function ProposalCard({
  proposal,
  token,
  refresh,
}: {
  proposal: ListAssistantProposals200Item;
  token: string;
  refresh: () => Promise<void>;
}) {
  const cache = useQueryClient();
  const operation = useOperation();
  function showOutcome(updated: ListAssistantProposals200Item) {
    cache.setQueryData<ListAssistantProposals200Item[]>(
      ['assistant-proposals', token],
      (previous) =>
        previous
          ? previous.map((item) => (item.id === updated.id ? updated : item))
          : [updated],
    );
  }
  const before = fields(proposal.summary.before);
  const after = fields(proposal.summary.after);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const [expired, setExpired] = useState(
    () => Date.parse(proposal.expiresAt) <= Date.now(),
  );
  useEffect(() => {
    const delay = Date.parse(proposal.expiresAt) - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setExpired(true), delay);
    return () => window.clearTimeout(timer);
  }, [proposal.expiresAt]);
  return (
    <Card withBorder data-testid={`proposal-${proposal.id}`}>
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>
            {proposal.type === 'settings'
              ? 'Review settings change'
              : 'Review order action'}
          </Title>
          <Badge color={proposal.status === 'applied' ? 'teal' : 'gray'}>
            {proposal.status === 'pending' && expired
              ? 'expired'
              : proposal.status}
          </Badge>
        </Group>
        <Text>{proposal.summary.description}</Text>
        <Table.ScrollContainer minWidth={420}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Field</Table.Th>
                <Table.Th>Current</Table.Th>
                <Table.Th>Proposed</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {keys.map((key) => (
                <Table.Tr key={key}>
                  <Table.Td>{labels[key] ?? key}</Table.Td>
                  <Table.Td style={{ overflowWrap: 'anywhere' }}>
                    {display(key, before[key])}
                  </Table.Td>
                  <Table.Td style={{ overflowWrap: 'anywhere' }}>
                    {display(key, after[key])}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {proposal.status === 'pending' && (
          <Text size="sm" c="dimmed">
            Only these stored changes will be applied. Expires{' '}
            {new Date(proposal.expiresAt).toLocaleTimeString()}.
          </Text>
        )}
        {operation.error && (
          <Alert color="red" title="Operation was not confirmed">
            {operation.error} If state changed, ask for a new proposal and
            review it again.
          </Alert>
        )}
        {proposal.status === 'pending' && !expired && (
          <Group>
            <Button
              loading={operation.busy}
              onClick={() =>
                void operation.run(async () => {
                  const confirmed = await read(
                    confirmAssistantProposal(
                      proposal.id,
                      { confirmed: true },
                      auth(token),
                    ),
                  );
                  showOutcome(confirmed);
                  await refresh();
                })
              }
            >
              Confirm and apply
            </Button>
            <Button
              variant="default"
              disabled={operation.busy}
              onClick={() =>
                void operation.run(async () => {
                  const rejected = await read(
                    rejectAssistantProposal(
                      proposal.id,
                      { rejected: true },
                      auth(token),
                    ),
                  );
                  showOutcome(rejected);
                  await refresh();
                })
              }
            >
              Reject proposal
            </Button>
          </Group>
        )}
        {proposal.status === 'applied' && (
          <Alert color="teal">
            Applied successfully. Repeated confirmation returns this operation’s
            saved result.
          </Alert>
        )}
        {proposal.outcome != null && (
          <details>
            <summary>Operation result</summary>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(proposal.outcome, null, 2)}
            </pre>
          </details>
        )}
      </Stack>
    </Card>
  );
}

type Message = {
  id: string;
  role: 'Operator' | 'Assistant';
  text: string;
  status?: AssistantChat200['status'];
  trace?: AssistantChat200['trace'];
};

export function AssistantPanel({
  token,
  refresh,
}: {
  token: string;
  refresh: () => Promise<void>;
}) {
  const cache = useQueryClient();
  const [message, setMessage] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);
  const operation = useOperation();
  const proposals = useQuery({
    queryKey: ['assistant-proposals', token],
    queryFn: () => read(listAssistantProposals(auth(token))),
    retry: false,
  });
  async function refreshAll() {
    setRefreshWarning(null);
    try {
      await refresh();
      const latest = await proposals.refetch();
      if (latest.error) throw latest.error;
    } catch {
      setRefreshWarning(
        'The latest data could not be refreshed. Saved operation results remain shown. Retry refresh to load the current state.',
      );
    }
  }
  function send(event: FormEvent) {
    event.preventDefault();
    const text = message.trim();
    if (!text || operation.busy) return;
    setMessages((previous) => [
      ...previous,
      { id: crypto.randomUUID(), role: 'Operator', text },
    ]);
    setMessage('');
    void operation.run(async () => {
      const result = await read(
        assistantChat(
          { message: text, ...(conversationId ? { conversationId } : {}) },
          auth(token),
        ),
      );
      setConversationId(result.conversationId);
      if (result.proposals.length) {
        cache.setQueryData<ListAssistantProposals200Item[]>(
          ['assistant-proposals', token],
          (previous) => {
            const latest = new Map(
              (previous ?? []).map((proposal) => [proposal.id, proposal]),
            );
            for (const proposal of result.proposals)
              latest.set(proposal.id, proposal);
            return [...latest.values()];
          },
        );
      }
      setMessages((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          role: 'Assistant',
          text: result.reply,
          status: result.status,
          trace: result.trace,
        },
      ]);
      await proposals.refetch();
    });
  }
  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>AI operations assistant</Title>
        <Text c="dimmed" size="sm">
          Inspect live restaurant data, diagnose ordering issues, and propose
          changes. Every mutation needs your explicit confirmation below.
        </Text>
      </div>
      <Group>
        {[
          "Why can't customers place delivery orders right now?",
          'Set the delivery minimum to €20 and the fee to €3.50. Leave pickup unchanged.',
        ].map((prompt) => (
          <Button
            key={prompt}
            variant="light"
            size="xs"
            disabled={operation.busy}
            onClick={() => setMessage(prompt)}
          >
            {prompt.startsWith('Why')
              ? 'Diagnose delivery'
              : 'Propose delivery settings'}
          </Button>
        ))}
      </Group>
      <ScrollArea.Autosize mah={560}>
        <Stack>
          {messages.length === 0 && (
            <Text c="dimmed">
              Ask about settings or an order. Include an order ID when
              requesting a specific order action.
            </Text>
          )}
          {messages.map((entry) => (
            <Card
              key={entry.id}
              withBorder
              {...(entry.role === 'Operator' ? { bg: 'gray.0' } : {})}
            >
              <Stack gap="xs">
                <Group>
                  <Text fw={600}>{entry.role}</Text>
                  {entry.status && (
                    <Badge variant="light">
                      {entry.status.replaceAll('_', ' ')}
                    </Badge>
                  )}
                </Group>
                <Text style={{ whiteSpace: 'pre-wrap' }}>{entry.text}</Text>
                {!!entry.trace?.length && (
                  <details>
                    <summary>
                      Tool calls and results ({entry.trace.length})
                    </summary>
                    <Text size="xs" c="dimmed">
                      Tool names and inputs are model-supplied requests. They
                      may contain unverified text. Server results record
                      observed facts or errors.
                    </Text>
                    {entry.trace.map((trace, index) => (
                      <div key={`${trace.toolCallId}:${index}`}>
                        <Text size="sm" fw={600}>
                          {trace.toolName} · {trace.status}
                        </Text>
                        <pre
                          style={{
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {JSON.stringify(
                            { input: trace.input, result: trace.output },
                            null,
                            2,
                          )}
                        </pre>
                      </div>
                    ))}
                  </details>
                )}
              </Stack>
            </Card>
          ))}
        </Stack>
      </ScrollArea.Autosize>
      {operation.error && (
        <Alert color="red" title="Assistant unavailable">
          {operation.error}
        </Alert>
      )}
      <form onSubmit={send}>
        <Stack>
          <Textarea
            label="Message to assistant"
            placeholder="Ask why delivery is blocked, request a settings change, or inspect an order…"
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
            minRows={3}
            maxLength={4000}
            disabled={operation.busy}
          />
          <Group>
            <Button
              type="submit"
              loading={operation.busy}
              disabled={!message.trim()}
            >
              Send message
            </Button>
            <Button
              variant="subtle"
              disabled={operation.busy || !conversationId}
              onClick={() => {
                setConversationId(null);
                setMessages([]);
              }}
            >
              New conversation
            </Button>
          </Group>
        </Stack>
      </form>
      <Group justify="space-between">
        <Title order={3}>Proposals and outcomes</Title>
        <Button variant="default" size="xs" onClick={() => void refreshAll()}>
          Refresh proposals
        </Button>
      </Group>
      {proposals.error && <Alert color="red">{proposals.error.message}</Alert>}
      {refreshWarning && (
        <Alert color="yellow" title="Refresh incomplete">
          {refreshWarning}
        </Alert>
      )}
      {proposals.isPending && (
        <Group>
          <Loader size="sm" />
          <Text>Loading proposals…</Text>
        </Group>
      )}
      {proposals.data?.length === 0 && (
        <Text c="dimmed">
          No proposals yet. Asking a question or proposing a change does not
          apply it.
        </Text>
      )}
      {proposals.data?.map((proposal) => (
        <ProposalCard
          key={`${proposal.id}:${proposal.status}`}
          proposal={proposal}
          token={token}
          refresh={refreshAll}
        />
      ))}
    </Stack>
  );
}
