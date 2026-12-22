# Assistant verification and remaining deliverables

Scope: assignment §2 plus assistant UI/verification deliverables. Auditor inspected assistant schemas/runtime/provider, scoped HTTP boundaries, shared transaction reuse and panel source. Runtime outcomes are coordinator-reported unless stated otherwise.

## Current checkpoint

The coordinator reports the final full check passed exit 0: 75/75 tests (36 ordering, 31 assistant, seven SDK transport and one infrastructure), all TypeScript projects, zero-warning lint, formatting and both builds. Assistant cases include forced proposal-finalization rollback tests. All ordinary tests are network-free and require no model credentials. These use injected scripted models and isolated real PostgreSQL; they verify server permissions/confirmation/domain outcomes without model credentials. The coordinator reports 3/3 Chromium workflows passed in 21.5 seconds: actual operator proposal UI confirmation/replay through the real Worker/PostgreSQL, missing-key chat 503 with no business effects and tenant clearing, and the complete ordering workflow. The proposal fixture uses a test-only Node scripted model, not a provider or production simulation mode. The browser run preceded the final tool-mode-only change, with no subsequent UI changes. Assistant contract/client regeneration hashes were stable, and frozen offline installation passed across all seven workspaces.

The code exposes only scoped reads, diagnosis, proposals and clarification to the model. Separate authenticated confirmation loads exact stored payload, version and expiry, and atomically executes shared ordering rules/history plus proposal outcome. Repeat/concurrent approval returns the saved outcome. Model text cannot approve a proposal. Generic diagnosis distinguishes global blockers and conditional minimums from cart-specific eligibility. [Assistant policy](assistant-policy.md) documents tools, 10-minute proposals and bounded execution details.

## Real-model execution: deferred by user

A real provider attempt returned HTTP 429 with credit_balance_exhausted. The local provider key is configured in ignored files; successful provider/model access has not been verified. The user explicitly chose to leave successful real-model verification pending. Do not make additional live calls under that deferral.

The implemented separate command is `pnpm assistant:demo --confirm-demo`. It requires OPENAI_API_KEY, OPENAI_MODEL (default gpt-6.1-terra) and TEST_DATABASE_URL in the ignored root environment. Local Worker bindings use apps/api/.dev.vars. The default model was attempted, not successfully evaluated; do not label it a successfully tested model. DATABASE_URL and TEST_DATABASE_URL must remain distinct; the command guards the isolated local test service and its explicit flag authorizes only validated fixture proposals.

When the user resumes provider verification, the command can record genuine sanitized diagnosis, confirmed-mutation, order-management and clarification outputs. No successful diagnosis/confirmed-mutation/clarification trace is presently claimed. The inspected [sanitized provider-failure record](../traces/provider-failure.json) contains failure metadata without credentials and is evidence only of the observed failure, never a substitute for the three required successful-capability trace categories. Scripted traces remain test evidence, never genuine model traces.

## Remaining exact deliverables

- Successful real-model tool-calling evaluation of diagnosis, precise confirmed settings change and valid order management, with the actual tested model/environment recorded.
- Three genuine sanitized traces required by the assignment: diagnosis, confirmed mutation, and clarification/failure. The observed provider failure alone cannot establish the other categories.
- Real-provider chat behavior remains unverified; combined 75-test checks and browser interface evidence are complete as scoped above.

No complete-assignment certification follows while real-model capability/evaluation and required trace coverage remain missing. No secret values are recorded here.

## Audit outcome

No remaining source-inspection blocker was identified after deadline/late-proposal fixes. The implementation was directed to add DB lock/statement limits and abort guards after audit exposed late proposal creation risk. Confirmation atomicity is independently tested by forcing finalization failures and verifying domain state/history rollback. Model behavior and genuine trace coverage remain separately incomplete. Prior ordering remote CI passed ([ordering CI](https://github.com/Abhi-red/odyssey-application/actions/runs/50928368354)); this assistant branch has not yet run remote CI.
