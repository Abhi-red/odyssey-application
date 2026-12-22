# Assistant verification

The response-grounding guard is locally verified. Coordinator-reported results: `pnpm check` passed 106/106 tests across six files in 114.05 seconds, all recursive types, zero-warning lint, repository formatting and both builds. Six browser workflows passed in 34.4 seconds. Targeted assistant integration/reply tests passed 51/51 in 13.22 seconds using real local PostgreSQL. The auditor inspected source and test assertions; command results are coordinator execution evidence.

## Grounded responses

[Response formatting](../packages/assistant/src/responses.ts) builds final replies from schema-validated, successful scoped tool outputs from the current run. Model final prose is discarded. Tool-free responses fail with EVIDENCE_REQUIRED; previous conversation facts cannot establish current eligibility. Ordinary reads explicitly state eligibility was not assessed.

Diagnosis uses fixed text for recognized blocker codes and explicit cart/no-cart caveats. Menu names/descriptions and blocker.message text are not copied into trusted summaries. Clarification kind selects a fixed server question; legacy model-authored question text is ignored. Unknown tool names are retained only in inspectable traces, not failure prose. Proposal messages do not claim execution; the separate authenticated confirmation path remains unchanged.

[Assistant integration cases](../tests/assistant.integration.test.ts) verify tool-free claims, contradictory prose after reads, irrelevant menu reads, stale conversation facts, observed order status versus claimed cancellation, injected clarification/menu/tool-name text, actual diagnosis and unchanged persisted state. [Reply unit tests](../tests/assistant-replies.test.ts) verify blocker-message injection is ignored. Source/test review found no remaining grounding blocker.

The six browser cases exercise code-owned chat facts/fixed clarification, exact confirmation/replay, refresh/draft/outcome recovery, missing-key isolation, concurrency and ordering. Chat transport alone delegates to the actual Node app with a scripted model and PostgreSQL; reads/confirmation use the Worker. This is real orchestration/UI/database coverage, not genuine-model browser evidence. Ordinary tests require local PostgreSQL but no external model calls or model credentials.

## Historical genuine provider evidence

The preserved [diagnosis](../traces/diagnosis.json), [confirmed mutation](../traces/confirmed-mutation.json), [order management](../traces/order-management.json) and [clarification](../traces/clarification.json) traces came from the successful pre-guard Anthropic evaluation using Messages API/AI SDK and `claude-haiku-5-5`. They show actual scoped tool calls, exact 2000/350-cent mutation with pickup preserved, separately confirmed cancellation/history and clarification. The historical [provider failure](../traces/provider-failure.json) records an earlier authentication failure.

These artifacts were not changed or relabeled as post-guard runs. Their free-form reply fields predate code-owned summaries. The auditor inspected them for tool/outcome coherence and credential patterns. No new paid model evaluation was performed for this guard; current provider behavior after the guard has not been separately live-evaluated. This limitation does not weaken deterministic proof that unsupported model prose is discarded.

## Configuration and scope

README documents Anthropic/OpenAI selection and ignored provider/model environment variables. `pnpm assistant:demo --confirm-demo` is a separate genuine-model command, guarded to the isolated local test database and explicitly checked fixture proposals. No silent provider fallback, billing changes or purchases occurred; exact model cost is unmeasured.

[Earlier tested main CI](https://github.com/Abhi-red/odyssey-application/actions/runs/51148917773) covers baseline `ce7fe8c`, not this new guard. Current results above are local evidence; no new CI result is implied. Model tool selection remains probabilistic, the guard does not prove every future response correct, and no production/load claim is made. See [assistant policy](assistant-policy.md) for authority and execution bounds.
