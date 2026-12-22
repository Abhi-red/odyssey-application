import type {
  ModelAdapter,
  ModelRequest,
  ModelResponse,
} from '../../packages/assistant/src/index.js';

export type ModelStep =
  ModelResponse | ((request: ModelRequest) => ModelResponse);

// There is no provider client or network fallback here. An unexpected model
// round is a test failure rather than a credential-dependent skipped assertion.
export class ScriptedModel implements ModelAdapter {
  readonly calls: ModelRequest[] = [];

  constructor(private readonly steps: ModelStep[]) {}

  async generate(request: ModelRequest): Promise<ModelResponse> {
    this.calls.push({ ...request, history: structuredClone(request.history) });
    const step = this.steps[this.calls.length - 1];
    if (!step) throw new Error('Unexpected model round in deterministic test');
    return typeof step === 'function' ? step(request) : step;
  }
}

export function tool(
  name: string,
  args: unknown,
  id = 'call-1',
): ModelResponse {
  return { toolCalls: [{ id, name, arguments: args }] };
}
