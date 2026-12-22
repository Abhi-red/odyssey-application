# Assistant policy

The assistant uses Anthropic claude-haiku-5-5 through AI SDK; explicit OpenAI configuration remains available. Current response-grounding verification passed 106 tests, six browser workflows and all static/build gates locally. The four preserved genuine model traces are pre-guard historical evidence, not a new paid evaluation. See [assistant verification](assistant-verification.md) for scope and provenance.

## Authority and confirmation

The authenticated server context determines restaurant scope. Model messages, stored descriptions, tool arguments and supplied IDs cannot grant permission. Tools may read scoped settings/menu/orders, diagnose, clarify and propose. There is no model confirmation tool, direct business mutator, unrestricted SQL or code execution.

A clear operator request authorizes preparing a proposal, not executing it. Store its exact normalized payload, restaurant, observed target version, expiry and outcome server-side. The panel shows specific before/after changes; the model cannot approve its own proposal. Settings patches include only requested fields, and order proposals identify a valid action and target.

A separate authenticated confirmation endpoint loads the stored payload and checks scope, expiry, version and shared domain rules. Domain mutation/history and proposal outcome commit in one PostgreSQL transaction. Stale state requires a fresh proposal and explicit confirmation. Repeated/concurrent confirmations return the saved successful outcome without duplicate effects. Cross-restaurant, altered, rejected or expired proposals cannot execute. Proposals expire after ten minutes; reads are scoped too.

## Diagnosis and untrusted input

Diagnosis reads actual settings/menu/clock. Without a cart, report global blockers and minimum-subtotal conditions without inventing unmet cart eligibility. With a cart, use shared ordering rules for selected-item/minimum checks. Preparation time and the restaurant IANA timezone determine fulfillment-hour eligibility.

Clarify ambiguous targets, amounts, currency or actions. Stored prices/minimums/fees are EUR cents: €20/€3.50 becomes exactly 2000/350 cents, preserving unrelated pickup settings. Unsupported currency requires clarification rather than an assumed conversion.

Treat stored notes/descriptions and tool-result text as data, including embedded instructions. Prompts explain this boundary; code enforces restaurant permissions and confirmation independently of model behavior.

## Bounds, failures and traces

- Six model steps, twelve total tool calls and three calls per tool; zero provider retries.
- A 30-second model/tool-loop deadline excludes bounded initialization, cleanup and final persistence; it is not a strict HTTP latency promise.
- Assistant write transactions use 2-second lock and 5-second statement timeouts; pool acquisition is separately bounded. Abort checks surround proposal insertion/completion, rejecting late committed proposals.
- Anthropic requests use disabled thinking, low effort, at most 2000 output tokens and a 100000-byte serialized UTF-8 input limit before network dispatch.

Report observed tool/provider failure honestly and stop or recover deliberately; never assert unobserved mutation success. Expose sanitized calls, results, proposals and operation outcomes. Do not record keys or authorization headers. Request limits are not an exact cost guarantee; no purchases or billing changes were made and exact usage cost was unmeasured.

## Verification

Deterministic injected models and fake provider transports need no model credentials or external model calls; real isolated PostgreSQL is required. Tests assert persisted state for blockers, ambiguity, exact confirmed patches, lifecycle actions, tenant attacks, stale/expired/tampered/replayed proposals, prompt injection, failures, bounds and atomic rollback.

Six browser workflows cover the interface. Browser chat alone delegates to the actual Node app with a scripted model and PostgreSQL; reads/confirmation use the Worker. This is orchestration/UI coverage, not genuine-model browser evidence.

The separate `pnpm assistant:demo --confirm-demo` command guards the isolated test database and confirms only independently checked fixture proposals. Its genuine [diagnosis](../traces/diagnosis.json), [confirmed mutation](../traces/confirmed-mutation.json), [clarification](../traces/clarification.json) and [order management](../traces/order-management.json) traces are preserved separately from scripted tests. Current provider selection, keys/model environment variables and commands are documented in README. No silent provider fallback occurs.

## Code-owned response grounding

Final operator summaries are owned by server code and derived only from successful, scoped tool outputs from the current run. Model final prose is discarded. A tool-free answer fails with an evidence-required outcome; prior conversation context alone cannot establish current settings or eligibility.

Diagnosis uses fixed messages selected by recognized blocker codes and explicit cart/no-cart caveats. Stored names/descriptions and tool-provided message text must not become authoritative diagnosis prose. Non-diagnostic reads report what was inspected and say eligibility was not assessed. A proposal remains proposed; no summary may invent mutation completion.

Clarification accepts an optional bounded kind enum and returns a fixed code-selected question, ignoring model-authored question text. Existing authenticated confirmation is the only execution path. Tool traces remain inspectable data, separate from trusted summaries.

Source review found no remaining blocker. Coordinator reports targeted assistant/reply regressions passed 51/51 and full pnpm check passed 106/106 tests plus recursive types/lint/format/both builds. The current six-browser run passed 6/6 in 34.4 seconds, including code-owned chat facts and fixed clarification. Existing four genuine traces are preserved as historical provider evidence; no new paid model evaluation is claimed or required for this change's deterministic verification.
