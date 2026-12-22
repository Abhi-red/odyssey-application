import { generateText, dynamicTool, type ModelMessage } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { DomainError } from '@odyssey/domain';
import { toolDefinitions, type ModelAdapter } from './schemas';

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;
}
function providerFailure(error: unknown, depth = 0): DomainError {
  const data = record(error);
  const status = data?.statusCode ?? data?.status;
  let body: unknown = data?.responseBody;
  if (typeof body === 'string' && body.length < 65536) {
    try {
      body = JSON.parse(body);
    } catch {
      body = undefined;
    }
  }
  const code = record(record(body)?.error)?.code;
  if (code === 'credit_balance_exhausted' || code === 'insufficient_quota')
    return new DomainError(
      'MODEL_CREDIT_EXHAUSTED',
      'The model provider has no credits or quota remaining. Add credits or increase quota before retrying.',
      503,
    );
  if (status === 401 || status === 403)
    return new DomainError(
      'MODEL_AUTH_FAILED',
      'The model provider rejected authentication or access. Check the configured API key and permissions.',
      503,
    );
  if (status === 429)
    return new DomainError(
      'MODEL_RATE_LIMITED',
      'The model provider rate limit was reached. Wait before retrying.',
      503,
    );
  if (status === 404)
    return new DomainError(
      'MODEL_UNAVAILABLE',
      'The configured model is unavailable. Check the model name and access.',
      503,
    );
  if (depth < 2 && (data?.lastError || data?.cause))
    return providerFailure(data.lastError ?? data.cause, depth + 1);
  return new DomainError(
    'MODEL_PROVIDER_FAILED',
    'The model provider could not complete the request. Retry after checking provider availability.',
    503,
  );
}

export function createRealModelAdapter(config: {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}): ModelAdapter {
  const openai = createOpenAI({
    apiKey: config.apiKey,
    ...(config.fetch ? { fetch: config.fetch } : {}),
  });
  return {
    async generate(request) {
      const messages: ModelMessage[] = [
        ...request.conversationMessages,
        { role: 'user', content: request.message },
      ];
      for (const observed of request.history) {
        messages.push({
          role: 'assistant',
          content: [
            {
              type: 'tool-call',
              toolCallId: observed.toolCallId,
              toolName: observed.toolName,
              input: observed.input,
            },
          ],
        });
        messages.push({
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: observed.toolCallId,
              toolName: observed.toolName,
              output: { type: 'text', value: JSON.stringify(observed.output) },
            },
          ],
        });
      }
      const tools = Object.fromEntries(
        Object.entries(toolDefinitions).map(([name, definition]) => [
          name,
          dynamicTool({
            description: definition.description,
            inputSchema: definition.inputSchema,
          }),
        ]),
      );
      try {
        const result = await generateText({
          model: openai.responses(config.model),
          system: request.system,
          messages,
          tools,
          maxRetries: 0,
          maxOutputTokens: 2000,
          abortSignal: request.signal,
        });
        return {
          text: result.text,
          toolCalls: result.toolCalls.map((call) => ({
            id: call.toolCallId,
            name: call.toolName,
            arguments: call.input,
          })),
        };
      } catch (error) {
        throw providerFailure(error);
      }
    },
  };
}
