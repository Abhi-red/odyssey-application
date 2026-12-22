import { generateText, dynamicTool, type ModelMessage } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { DomainError } from '@odyssey/domain';
import { toolDefinitions, type ModelAdapter } from './schemas';

export type ModelProvider = 'openai' | 'anthropic';
export const DEFAULT_OPENAI_MODEL = 'gpt-6.1-terra';
export const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-5-5';
export const DEFAULT_MODEL = DEFAULT_OPENAI_MODEL;
export const MAX_ANTHROPIC_REQUEST_BYTES = 100_000;
export function defaultModel(provider: ModelProvider = 'openai') {
  return provider === 'anthropic'
    ? DEFAULT_ANTHROPIC_MODEL
    : DEFAULT_OPENAI_MODEL;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;
}
function providerFailure(error: unknown, depth = 0): DomainError {
  if (error instanceof DomainError && error.code === 'MODEL_INPUT_TOO_LARGE')
    return error;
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
  const errorBody = record(record(body)?.error);
  const code = errorBody?.code;
  const anthropicCredit =
    errorBody?.type === 'invalid_request_error' &&
    typeof errorBody.message === 'string' &&
    /^Your credit balance is too low to access the Anthropic API\./.test(
      errorBody.message,
    );
  if (
    code === 'credit_balance_exhausted' ||
    code === 'insufficient_quota' ||
    anthropicCredit
  )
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
  provider?: ModelProvider;
  apiKey: string;
  model?: string;
  fetch?: typeof fetch;
}): ModelAdapter {
  const provider = config.provider ?? 'openai';
  if (!config.apiKey.trim())
    throw new DomainError(
      'ASSISTANT_NOT_CONFIGURED',
      'Set the selected provider API key before running the assistant',
      503,
    );
  if (provider !== 'openai' && provider !== 'anthropic')
    throw new DomainError('VALIDATION_ERROR', 'Unknown model provider', 400);
  const options = {
    apiKey: config.apiKey,
    ...(config.fetch ? { fetch: config.fetch } : {}),
  };
  const modelName = config.model || defaultModel(provider);
  const anthropicFetch: typeof fetch = async (input, init) => {
    const body = init?.body;
    if (
      typeof body !== 'string' ||
      new TextEncoder().encode(body).byteLength > MAX_ANTHROPIC_REQUEST_BYTES
    )
      throw new DomainError(
        'MODEL_INPUT_TOO_LARGE',
        'The model request exceeds the 100 KB input limit. Start a new conversation or narrow the requested data.',
        503,
      );
    return (config.fetch ?? globalThis.fetch)(input, init);
  };
  const model =
    provider === 'anthropic'
      ? createAnthropic({ ...options, fetch: anthropicFetch })(modelName)
      : createOpenAI(options).responses(modelName);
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
          model,
          system: request.system,
          messages,
          tools,
          maxRetries: 0,
          maxOutputTokens: 2000,
          abortSignal: request.signal,
          ...(provider === 'anthropic'
            ? {
                providerOptions: {
                  anthropic: { thinking: { type: 'disabled' }, effort: 'low' },
                },
              }
            : {}),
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
