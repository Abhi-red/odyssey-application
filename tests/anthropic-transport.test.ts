import { describe, expect, test } from 'vitest';
import {
  createRealModelAdapter,
  toolDefinitions,
  type ModelRequest,
} from '../packages/assistant/src/index.js';

const request = (): ModelRequest => ({
  system:
    'Use scoped reads and proposals. Only the operator may confirm changes.',
  message: 'Inspect pickup settings.',
  conversationMessages: [],
  history: [],
  tools: toolDefinitions,
  signal: new AbortController().signal,
});

type CapturedBody = {
  max_tokens: number;
  messages: unknown[];
  tools: { name: string; input_schema: unknown; execute?: unknown }[];
};

describe('Anthropic real SDK with credential-free injected HTTP transport', () => {
  test.each([
    {
      provider: 'anthropic' as const,
      expectedModel: 'claude-haiku-5-5',
      endpoint: '/v1/messages',
    },
    {
      provider: 'openai' as const,
      expectedModel: 'gpt-6.1-terra',
      endpoint: '/v1/responses',
    },
  ])(
    'uses the documented $provider default when model is omitted',
    async ({ provider, expectedModel, endpoint }) => {
      let captured: { model: string } | undefined;
      let path: string | undefined;
      const fakeFetch: typeof fetch = async (input, init) => {
        captured = JSON.parse(String(init?.body));
        path = new URL(input instanceof Request ? input.url : String(input))
          .pathname;
        return new Response(
          JSON.stringify({
            type: 'error',
            error: {
              type: 'authentication_error',
              code: 'invalid_api_key',
              message: 'Fixture authentication rejection',
              param: null,
            },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        );
      };
      const adapter = createRealModelAdapter({
        provider,
        apiKey: 'quality-fake-provider-key',
        fetch: fakeFetch,
      });
      await expect(adapter.generate(request())).rejects.toMatchObject({
        code: 'MODEL_AUTH_FAILED',
      });
      expect(captured?.model).toBe(expectedModel);
      expect(path).toBe(endpoint);
    },
  );

  test('enforces the serialized UTF-8 request cap before transport', async () => {
    let calls = 0;
    const fakeFetch: typeof fetch = async () => {
      calls++;
      throw new Error('Oversized request reached transport');
    };
    const adapter = createRealModelAdapter({
      provider: 'anthropic',
      apiKey: 'quality-fake-provider-key',
      model: 'quality-fixture-claude',
      fetch: fakeFetch,
    });
    const oversized = request();
    oversized.message = 'é'.repeat(60_000);
    await expect(adapter.generate(oversized)).rejects.toMatchObject({
      code: 'MODEL_INPUT_TOO_LARGE',
      status: 503,
    });
    expect(calls).toBe(0);
  });

  test('exchanges Messages tool_use/tool_result and bounds output without granting mutation authority', async () => {
    const captured: {
      url: string;
      authenticated: boolean;
      versioned: boolean;
      body: CapturedBody;
    }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      captured.push({
        url: input instanceof Request ? input.url : String(input),
        authenticated: headers.has('x-api-key'),
        versioned: headers.has('anthropic-version'),
        body: JSON.parse(String(init?.body)),
      });
      const first = captured.length === 1;
      return new Response(
        JSON.stringify({
          id: first ? 'msg_quality_tool' : 'msg_quality_answer',
          type: 'message',
          role: 'assistant',
          model: 'quality-fixture-claude',
          content: first
            ? [
                {
                  type: 'tool_use',
                  id: 'toolu_quality_settings',
                  name: 'read_settings',
                  input: {},
                },
              ]
            : [
                {
                  type: 'text',
                  text: 'The observed pickup setting is enabled.',
                },
              ],
          stop_reason: first ? 'tool_use' : 'end_turn',
          stop_sequence: null,
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const adapter = createRealModelAdapter({
      provider: 'anthropic',
      apiKey: 'quality-fake-provider-key',
      model: 'quality-fixture-claude',
      fetch: fakeFetch,
    });
    const first = await adapter.generate(request());
    expect(first.toolCalls).toEqual([
      { id: 'toolu_quality_settings', name: 'read_settings', arguments: {} },
    ]);
    const next = request();
    next.history.push({
      toolCallId: 'toolu_quality_settings',
      toolName: 'read_settings',
      input: {},
      output: { pickupEnabled: true },
    });
    const second = await adapter.generate(next);
    expect(second.text).toBe('The observed pickup setting is enabled.');
    expect(second.toolCalls).toEqual([]);
    expect(captured).toHaveLength(2);
    for (const sent of captured) {
      expect(new URL(sent.url).pathname).toBe('/v1/messages');
      expect(sent.authenticated).toBe(true);
      expect(sent.versioned).toBe(true);
      expect(sent.body.max_tokens).toBe(2000);
      expect(sent.body.tools.map(({ name }) => name).sort()).toEqual(
        Object.keys(toolDefinitions).sort(),
      );
      for (const tool of sent.body.tools) {
        expect(tool.name).not.toMatch(
          /confirm|approve|execute|update_settings|sql/,
        );
        expect(tool.execute).toBeUndefined();
        expect(JSON.stringify(tool.input_schema)).not.toContain('restaurantId');
      }
    }
    expect(captured[1]!.body.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'assistant',
          content: expect.arrayContaining([
            expect.objectContaining({
              type: 'tool_use',
              id: 'toolu_quality_settings',
              name: 'read_settings',
              input: {},
            }),
          ]),
        }),
        expect.objectContaining({
          role: 'user',
          content: expect.arrayContaining([
            expect.objectContaining({
              type: 'tool_result',
              tool_use_id: 'toolu_quality_settings',
              content: JSON.stringify({ pickupEnabled: true }),
            }),
          ]),
        }),
      ]),
    );
  });

  test.each([
    {
      status: 400,
      type: 'invalid_request_error',
      message:
        'Your credit balance is too low to access the Anthropic API. PRIVATE_PROVIDER_DIAGNOSTIC',
      expected: 'MODEL_CREDIT_EXHAUSTED',
    },
    {
      status: 401,
      type: 'authentication_error',
      message: 'PRIVATE_PROVIDER_DIAGNOSTIC',
      expected: 'MODEL_AUTH_FAILED',
    },
    {
      status: 429,
      type: 'rate_limit_error',
      message: 'PRIVATE_PROVIDER_DIAGNOSTIC',
      expected: 'MODEL_RATE_LIMITED',
    },
    {
      status: 404,
      type: 'not_found_error',
      message: 'PRIVATE_PROVIDER_DIAGNOSTIC',
      expected: 'MODEL_UNAVAILABLE',
    },
    {
      status: 400,
      type: 'invalid_request_error',
      message: 'PRIVATE_PROVIDER_DIAGNOSTIC',
      expected: 'MODEL_PROVIDER_FAILED',
    },
  ])(
    'sanitizes $status/$type as $expected with no SDK retries',
    async ({ status, type, message, expected }) => {
      let calls = 0;
      const fakeFetch: typeof fetch = async () => {
        calls++;
        return new Response(
          JSON.stringify({
            type: 'error',
            error: { type, message },
            request_id: 'quality_request',
          }),
          { status, headers: { 'content-type': 'application/json' } },
        );
      };
      const adapter = createRealModelAdapter({
        provider: 'anthropic',
        apiKey: 'quality-fake-provider-key',
        model: 'quality-fixture-claude',
        fetch: fakeFetch,
      });
      let failure: unknown;
      try {
        await adapter.generate(request());
      } catch (error) {
        failure = error;
      }
      expect(failure).toMatchObject({ code: expected, status: 503 });
      expect(String(failure)).not.toContain('PRIVATE_PROVIDER_DIAGNOSTIC');
      expect(JSON.stringify(failure)).not.toContain(
        'PRIVATE_PROVIDER_DIAGNOSTIC',
      );
      expect(calls).toBe(1);
    },
  );
});
