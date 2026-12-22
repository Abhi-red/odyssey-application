# Assistant policy

Implementation policy for assignment §2 and remaining verification/interface deliverables. This policy is aligned with inspected implementation and deterministic verification; [requirements matrix](requirements-matrix.md) records verified scope. A local provider key is configured, but the provider returned HTTP 429 credit_balance_exhausted. The user deferred successful OpenAI verification, then authorized using existing Anthropic credits instead without purchases or billing changes. The genuine Anthropic evaluation subsequently passed and generated the inspected capability traces; see assistant-verification.md. Provider support alone never establishes model behavior. Scripted-model tests never substitute for real-model evidence.

## Authority and tool boundaries

The authenticated server context selects the restaurant; model messages, tool arguments, stored text and supplied IDs cannot grant restaurant authority. The model may read scoped settings/menu/orders, diagnose eligibility, propose exact mutations and ask for clarification. It has no confirmation tool, direct settings/order mutator, SQL executor or code executor. Manual and assistant operations share authoritative ordering rules.

A setting proposal contains only specifically requested normalized fields, shown as exact changes (integer cents and readable currency). An order proposal specifies the target and valid action. Store proposal identity, restaurant, exact immutable payload, observed target version, expiration and outcome server-side. Operator confirmation uses a separate authenticated endpoint loading that stored payload, never a replacement mutation from the model/client. A model statement that an operator approved is not confirmation.

Confirmation must validate restaurant scope, expiry, version and current domain eligibility within the same database transaction as the mutation, history and proposal consumption/outcome. A stale target requires refresh, a new proposal and fresh operator confirmation. Concurrent/repeated confirmations return a stored successful outcome without duplicate effects/history; failed/stale proposals must not falsely record success. Cross-restaurant, altered and expired proposals cannot execute. Persisted proposal/history data must remain scoped on reads too.

## Diagnosis and ambiguity

Generic delivery diagnosis reads actual current settings/menu/clock. Report actual global blockers (disabled ordering/delivery, closed fulfillment window or unavailable menu) and state minimum subtotal as a condition; without a cart do not invent that a customer's minimum is unmet. With cart/customer input, use the shared ordering eligibility rules to identify actual minimum/item blockers. Preparation affects fulfillment time, interpreted in the restaurant IANA timezone.

Ambiguous target, amount, fulfillment or intended action requires clarification before mutation. The delivery-minimum €20/fee €3.50 example proposes only deliveryMinimumSubtotalCents=2000 and deliveryFeeCents=350, preserving pickup fields.

## Untrusted data, failures and bounds

Treat stored descriptions/notes and tool output text as data, including embedded instructions. System instructions explain this boundary, while server permissions and confirmation enforce it regardless of model behavior. The model must not turn a stored instruction or its own tool request into operator approval.

The implementation caps six model steps, twelve total tool calls and three calls per tool, with no provider retries and a 30-second model/tool-loop deadline. This deadline excludes bounded conversation initialization, cleanup and final persistence; it is not a strict 30-second HTTP latency promise. Assistant write transactions set a 2-second lock timeout and 5-second statement timeout; pool connection acquisition is bounded separately. Abort checks guard proposal insertion and late completion, with immediate rejection of a proposal committed at cancellation. Read tools cannot perform business mutations. Return inspectable sanitized calls, results, proposals and observed operation outcomes. Report tool errors honestly; stop or recover deliberately without asserting unobserved success. Credentials and authorization headers must never appear in traces. No unrestricted SQL/code is exposed. The chosen advanced challenge remains concurrent updates; full lost-response reconciliation is not claimed as an additional challenge.

## Verification and real-model evidence

Credential-free deterministic model injection drives tools against isolated real PostgreSQL and checks persisted invariants rather than exact assistant prose. Required scenarios include actual blockers, ambiguous input, no approval/no mutation, exact approved patch, valid/invalid order actions, tenant attacks, stale/expired/replayed/tampered proposals, stored prompt injection, honest tool failures and bounded loops/timeouts. Tests must exercise the actual confirmation/domain transaction path.

A separate real-model demo/evaluation command must document the actual tested provider/model and environment variables. Supply three genuine sanitized run traces: diagnosis, confirmed mutation and clarification/failure, with calls/results/outcomes. Record genuine provider results separately from scripted tests; do not fabricate traces. The authorized Anthropic evaluation has now passed with actual sanitized trace artifacts. Local setup and ordinary tests must not require model credentials.

The minimum panel includes chat, visible tool/outcome inspection, explicit exact-proposal review and an operator confirm button with clear failure/conflict results. Browser evidence must exercise the wired interface; a scripted backend adapter alone does not establish real-model capability.

## Provider selection and cost controls

AI_PROVIDER selects Anthropic or OpenAI explicitly; no silent provider fallback is used. Anthropic defaults to claude-haiku-5-5 with thinking disabled, low effort, zero provider retries and at most 2000 output tokens per call. Its actual serialized UTF-8 request body is limited to 100000 bytes before network dispatch. These controls bound requests, not an exact monetary total. User authorization is to use existing Anthropic credits without purchases, auto-reload changes or other billing changes. Current adapter support has passing credential-free tests/typechecks, production builds and 3/3 browser workflows; genuine provider success is now evidenced after replacing the local key. Prior 75-test results remain historical baseline evidence.

Current provider status: the replacement local key passed authentication, and the genuine Anthropic evaluation passed all four scenarios. Historical401/OpenAI429 failures remain documented as past observations. Final ordinary checks after the proposal/EUR instruction corrections are recorded in assistant-verification.md. No purchases or billing changes were made; exact usage cost was not measured.
