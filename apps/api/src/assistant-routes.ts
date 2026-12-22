import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import {
  assistantInputSchema,
  assistantRunSchema,
  proposalSchema,
  confirmProposalSchema,
  rejectProposalSchema,
} from '@odyssey/assistant';
import type { ApiEnvironment } from './app';

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: errorSchema } },
});
const errors = {
  400: errorResponse(
    'Invalid request; the client cannot supply tool results or approval metadata.',
  ),
  401: errorResponse('Restaurant bearer token required.'),
  404: errorResponse('Conversation or proposal not found in this restaurant.'),
  409: errorResponse(
    'Proposal is stale, already rejected, or conflicts with current state. Review a new proposal.',
  ),
  410: errorResponse('Proposal expired; request and review a new proposal.'),
  422: errorResponse('The requested operation violates an ordering rule.'),
  500: errorResponse('Unexpected service failure.'),
  503: errorResponse('Assistant provider is unavailable or not configured.'),
};
const security = [{ bearerAuth: [] }];
const params = z.object({ id: z.uuid() });

export function registerAssistantRoutes(api: OpenAPIHono<ApiEnvironment>) {
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/assistant/chat',
      operationId: 'assistantChat',
      tags: ['Assistant'],
      security,
      request: {
        body: {
          required: true,
          content: { 'application/json': { schema: assistantInputSchema } },
        },
      },
      responses: {
        200: {
          description:
            'Bounded assistant response, inspected tool trace and proposed operations. This route cannot confirm mutations.',
          content: { 'application/json': { schema: assistantRunSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('assistant')
          .run(c.get('restaurantScope'), c.req.valid('json')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/assistant/proposals',
      operationId: 'listAssistantProposals',
      tags: ['Assistant'],
      security,
      responses: {
        200: {
          description:
            'Restaurant-scoped proposed operations and persisted outcomes.',
          content: { 'application/json': { schema: z.array(proposalSchema) } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c.get('assistant').listProposals(c.get('restaurantScope')),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'get',
      path: '/api/assistant/proposals/{id}',
      operationId: 'getAssistantProposal',
      tags: ['Assistant'],
      security,
      request: { params },
      responses: {
        200: {
          description: 'Exact proposed mutation, expiry, status and outcome.',
          content: { 'application/json': { schema: proposalSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('assistant')
          .getProposal(c.get('restaurantScope'), c.req.valid('param').id),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/assistant/proposals/{id}/confirm',
      operationId: 'confirmAssistantProposal',
      tags: ['Assistant'],
      security,
      request: {
        params,
        body: {
          required: true,
          content: { 'application/json': { schema: confirmProposalSchema } },
        },
      },
      responses: {
        200: {
          description:
            'Operator-confirmed stored mutation and persisted outcome. Repeated confirmation returns the original outcome.',
          content: { 'application/json': { schema: proposalSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('assistant')
          .confirm(
            c.get('restaurantScope'),
            c.req.valid('param').id,
            c.req.valid('json'),
          ),
        200,
      ),
  );
  api.openapi(
    createRoute({
      method: 'post',
      path: '/api/assistant/proposals/{id}/reject',
      operationId: 'rejectAssistantProposal',
      tags: ['Assistant'],
      security,
      request: {
        params,
        body: {
          required: true,
          content: { 'application/json': { schema: rejectProposalSchema } },
        },
      },
      responses: {
        200: {
          description:
            'Proposal rejected without changing restaurant settings or orders.',
          content: { 'application/json': { schema: proposalSchema } },
        },
        ...errors,
      },
    }),
    async (c) =>
      c.json(
        await c
          .get('assistant')
          .reject(
            c.get('restaurantScope'),
            c.req.valid('param').id,
            c.req.valid('json'),
          ),
        200,
      ),
  );
}
