# Engineering note

The application is complete on `main`. [Tested main CI](https://github.com/Abhi-red/odyssey-application/actions/runs/51148917773) passed for `ce7fe8c`: 91 tests, six browser workflows, type/lint/format checks and both builds. Genuine Anthropic evaluation and four sanitized traces provide separate model-behavior evidence.

## Decisions

- Keep the prescribed TypeScript/pnpm/Hono Worker/PostgreSQL/Drizzle/drizzle-zod/OpenAPI/Orval stack. Persisted models originate in Drizzle; HTTP and assistant tools share domain rules for eligibility, prices, snapshots, retries and lifecycle actions.
- Select **concurrent updates** as the advanced challenge. Restaurant-row locks serialize writes, while observed versions reject stale changes. This favors clear consistency over maximum write throughput. Orders/history and confirmed proposals/outcomes commit atomically.
- Give the model read, diagnose, clarify and propose tools only. A separate authenticated operator endpoint confirms the exact stored mutation after scope/version/expiry checks. Replays return the saved result.
- Use Anthropic Messages via AI SDK with `claude-haiku-5-5` for the tested real-model path; retain explicit OpenAI configuration. The panel covers settings, orders, menu and assistant review/confirmation.

## Assumptions and limitations

Money is integer EUR cents. Fulfillment is elapsed preparation time after an injected clock instant, checked against half-open restaurant-local windows, including previous-day overnight hours. Retry identities bind committed orders; failed validation attempts leave keys unreserved. See [ordering policy](ordering-policy.md) and [assistant policy](assistant-policy.md).

Ordinary tests make no external model calls and need no model credentials; real local PostgreSQL is required. Browser chat uses an explicitly injected scripted model through the actual Node app, with real database state and Worker confirmation. Genuine provider traces are separate evidence. Fresh-source local setup used existing PostgreSQL services, so it is not an empty-database bootstrap proof.

Local deployment is the target; production deployment/load behavior and additional advanced challenges are outside scope. Model responses remain probabilistic. No mandatory unfinished item is known. Exact model usage cost was not measured; no purchases or billing changes were made.

## Time spent

Approximately **3 hours total active project time**, based on the user-provided estimate covering all phases. This is approximate elapsed effort, not summed agent-hours. Earlier ordering/initial-assistant observations covered only part of that total.

## Coding-agent direction and verification

The coordinator instructions below are paraphrased, not verbatim prompts. Verification refers to the existing [91-test/six-browser CI baseline](https://github.com/Abhi-red/odyssey-application/actions/runs/51148917773).

### 1. Concurrent manual/AI updates and stale proposals

**Direction:** The coordinator instructed the implementation agent to preserve the observed version, restaurant lock and exact persisted proposal payload when manual and assistant operations compete. A stale proposal must require fresh review/confirmation rather than automatically rebasing onto newer state.

**Agent output:** The implementation agent retained shared transactional ordering rules and added actionable stale-proposal metadata: `currentVersion`, `proposalId` and `requiresNewProposal`. See [confirmation handling](../packages/assistant/src/index.ts) and [domain updates](../packages/domain/src/index.ts).

**Verification/result:** The quality agent added distinct-pool HTTP races for manual settings/order changes against assistant confirmation. [Assistant tests](../tests/assistant.integration.test.ts) and [ordering tests](../tests/ordering.integration.test.ts) assert one success/one conflict, the exact persisted winner, one version/history increment, unchanged losing payload and safe replay. The passing baseline includes these cases and stale-proposal recovery requiring a newly confirmed proposal.

### 2. Refresh recovery and requests in flight

**Direction:** The coordinator asked the implementation agent to retain chat, drafts and saved outcomes across refresh failures, and disable cart editing while quote/submission requests are pending.

**Agent output:** The implementation agent updated [main](../apps/web/src/main.tsx), [orders](../apps/web/src/orders-panel.tsx) and [assistant](../apps/web/src/assistant-panel.tsx): cached panels remain mounted, confirmation outcomes appear before refetch, refresh warnings are separate and cart inputs lock while busy.

**Verification/result:** The quality agent's [assistant-chat case](../e2e/assistant-chat.spec.ts) exercises retained drafts/tool traces and successful confirmation despite refresh failure using the actual Node app, scripted model and PostgreSQL. The [ordering-interaction case](../e2e/ordering-interaction.spec.ts) holds real Worker responses, checks locked inputs and verifies the persisted order. Both pass within the six-browser baseline; neither claims genuine-model browser behavior.
