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

1. **Migration dependencies:** real setup exposed PostgreSQL 42830 when foreign keys preceded referenced uniqueness. The implementation owner corrected migration ordering; setup and real PostgreSQL tests then passed.
2. **Proposal cancellation and atomicity:** review found a late-proposal timeout race. The implementation owner added lock/statement limits, insertion abort guards and late rejection. Source review confirmed them; independent forced-finalization tests verified domain/history rollback.
3. **Genuine model behavior:** evaluation exposed redundant permission before preparing a cancellation proposal and dollar labels for EUR cents. Instructions were corrected; the full genuine evaluation reran successfully, regenerating traces with EUR wording, the exact 2000/350-cent settings patch, pickup preservation and coherent cancellation history.
4. **UI recovery:** review required retaining drafts/chat and saved outcomes across refresh failures, and locking cart inputs during requests. Independent browser cases exercised actual orchestration/HTTP/database paths; all six workflows passed. An expired test fixture was moved beside its test without weakening production 10-minute expiry.
