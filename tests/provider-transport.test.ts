import { describe, expect, test } from 'vitest';
import {
  createRealModelAdapter,
  toolDefinitions,
  type ModelRequest,
} from '../packages/assistant/src/index.js';

const modelRequest = (): ModelRequest => ({
  system:
    'Use scoped read tools. Proposals require separate operator confirmation.',
  message: 'Inspect settings.',
  conversationMessages: [],
  history: [],
  tools: toolDefinitions,
  signal: new AbortController().signal,
});

describe('real AI SDK adapter over deterministic in-memory HTTP transport', () => {
  test('uses Responses API and exposes narrow tools without execution or approval authority', async () => {
    const captured: {
      url: string;
      authenticated: boolean;
      body: {
        tools: {
          type: string;
          name: string;
          execute?: unknown;
          parameters: unknown;
        }[];
      };
    }[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      captured.push({
        url: input instanceof Request ? input.url : String(input),
        authenticated: new Headers(init?.headers).has('authorization'),
        body: JSON.parse(String(init?.body)),
      });
      return new Response(
        JSON.stringify({
          id: 'resp_quality_fixture',
          object: 'response',
          created_at: 0,
          status: 'completed',
          model: 'quality-fixture-model',
          output: [
            {
              type: 'function_call',
              id: 'fc_quality_fixture',
              call_id: 'call_quality',
              name: 'read_settings',
              arguments: '{}',
              status: 'completed',
            },
          ],
          usage: {
            input_tokens: 10,
            output_tokens: 5,
            total_tokens: 15,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens_details: { reasoning_tokens: 0 },
          },
          error: null,
          incomplete_details: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };
    const adapter = createRealModelAdapter({
      apiKey: 'quality-fake-provider-key',
      model: 'quality-fixture-model',
      fetch: fakeFetch,
    });
    const result = await adapter.generate(modelRequest());
    expect(captured).toHaveLength(1);
    expect(new URL(captured[0]!.url).pathname).toBe('/v1/responses');
    expect(captured[0]!.authenticated).toBe(true);
    expect(captured[0]!.body.tools.map(({ name }) => name).sort()).toEqual(
      Object.keys(toolDefinitions).sort(),
    );
    for (const definition of captured[0]!.body.tools) {
      expect(definition.type).toBe('function');
      expect(definition.execute).toBeUndefined();
      expect(definition.name).not.toMatch(
        /confirm|approve|execute|update_settings|sql/,
      );
      expect(JSON.stringify(definition.parameters)).not.toContain(
        'restaurantId',
      );
    }
    expect(result.toolCalls).toEqual([
      { id: 'call_quality', name: 'read_settings', arguments: {} },
    ]);
  });

  test.each([
    {
      status: 429,
      providerCode: 'credit_balance_exhausted',
      expectedCode: 'MODEL_CREDIT_EXHAUSTED',
    },
    {
      status: 429,
      providerCode: 'insufficient_quota',
      expectedCode: 'MODEL_CREDIT_EXHAUSTED',
    },
    {
      status: 401,
      providerCode: 'invalid_api_key',
      expectedCode: 'MODEL_AUTH_FAILED',
    },
    {
      status: 429,
      providerCode: 'rate_limit_exceeded',
      expectedCode: 'MODEL_RATE_LIMITED',
    },
    {
      status: 404,
      providerCode: 'model_not_found',
      expectedCode: 'MODEL_UNAVAILABLE',
    },
    {
      status: 500,
      providerCode: 'server_error',
      expectedCode: 'MODEL_PROVIDER_FAILED',
    },
  ])(
    'maps HTTP $status/$providerCode to safe $expectedCode without retrying',
    async ({ status, providerCode, expectedCode }) => {
      let requests = 0;
      const diagnostic = 'PRIVATE_PROVIDER_BODY_DIAGNOSTIC';
      const fakeFetch: typeof fetch = async () => {
        requests++;
        return new Response(
          JSON.stringify({
            error: {
              message: diagnostic,
              type: 'provider_error',
              code: providerCode,
              param: null,
            },
          }),
          { status, headers: { 'content-type': 'application/json' } },
        );
      };
      const adapter = createRealModelAdapter({
        apiKey: 'quality-fake-provider-key',
        model: 'quality-fixture-model',
        fetch: fakeFetch,
      });
      let observed: unknown;
      try {
        await adapter.generate(modelRequest());
      } catch (failure) {
        observed = failure;
      }
      expect(observed).toMatchObject({ code: expectedCode, status: 503 });
      expect(String(observed)).not.toContain(diagnostic);
      expect(JSON.stringify(observed)).not.toContain(diagnostic);
      expect(requests).toBe(1);
    },
  );
});
