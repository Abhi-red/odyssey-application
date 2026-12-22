# Implementation plan

Historical architecture baseline, now implemented in part: setup plus the ordering/domain/API/panel slice exists with Drizzle migrations, deterministic seeds and generated contracts. Ordering checks and Chromium workflow have passed (see ordering-verification.md for scope and current reruns); assistant implementation and deterministic verification now exist; successful Anthropic verification and the required genuine traces are now supplied; prior provider failures are historical. The steps below preserve the original dependency plan rather than certify completion. Target delivery is 1–2 working days, prioritizing backend correctness and agent reliability.

## 1. Establish the contract and persistence

- Required stack: TypeScript, pnpm, Hono on Cloudflare Workers, PostgreSQL, Drizzle ORM, drizzle-zod, OpenAPI, and Orval-generated frontend API types/client.
- Chosen and installed: React with Vite and Mantine for the panel; AI SDK is installed for future bounded model tool calling. These are optional choices, not assignment requirements. Select a real model/provider and document the tested model and required environment variables.
- Define Drizzle models for restaurants/settings, menu items, customers, quotes, orders, item snapshots, lifecycle history, submission retry identities, and operator proposals. Derive persisted-model validation through drizzle-zod; expose explicit request/response contracts in OpenAPI.
- Provide migrations and one documented local setup command with deterministic seeds: two differently configured restaurants, menu/customers, historical orders, and distinct demo bearer tokens mapped server-side to restaurants. Select a Workers-compatible PostgreSQL connection path before implementation; do not add infrastructure beyond what local execution requires.

## 2. Implement shared domain operations

Build domain services with an injected clock and scoped database context. HTTP handlers and agent tools call these same operations; neither duplicates eligibility, totals, lifecycle, permission, or concurrency rules. Resolve restaurant authority from authenticated server-side token mapping before accessing data. Apply the restaurant predicate to every read/write, including nested IDs, proposals, history, and tool calls.

- Validate all ten settings atomically: accepting orders; independent pickup/delivery flags; IANA timezone; weekly opening hours; preparation time; separate pickup/delivery minimums; delivery-only fee; auto-accept. Invalid updates leave the valid configuration intact.
- Evaluate ASAP fulfillment at clock time plus preparation time in restaurant-local hours. Handle one daily window and windows spanning midnight, including the preceding day's window. Document exact opening/closing boundaries and closed-day representation.
- Calculate money in integer cents server-side; reject invalid quantities, unavailable items, unsupported fulfillment and unmet minimums. Return structured eligibility blockers reusable by assistant diagnosis.
- Quote current menu/settings and submit with current-rule revalidation. Changed totals require review; do not silently accept a changed price. Persist item names, unit prices, fees and totals as immutable historical snapshots.
- Create an explicit lifecycle transition table with pending/accepted initial state determined by auto-accept, valid action commands, and terminal states. Write order changes and history in one transaction.
- Use a restaurant-scoped unique submission retry identity plus canonical input comparison. Same identity/input returns the original order; changed input conflicts. Coordinate uniqueness and transaction handling so concurrent retries create one order and coherent history.

## 3. Add concurrent updates as the advanced challenge

Use monotonically increasing versions for settings and orders. Require the observed version on manual updates and proposed agent mutations. A conditional update must match restaurant, entity ID, and version; increment the version and append relevant history atomically. A stale version returns a structured conflict with a refresh/review action, never a silent overwrite. Revalidate inside the mutation transaction. Tests must exercise two actual database sessions observing the same version and prove only one write succeeds. An agent conflict requires a refreshed proposal and new operator confirmation.

## 4. Add the assistant and exact confirmation enforcement

Expose narrow, structured tools: read settings/menu/blockers, list/read orders, propose a settings patch, and propose an order action. Avoid arbitrary SQL/code tools. Provide a server-side execution path for an authenticated operator to confirm a stored proposal; a model tool cannot confirm or execute its own proposal.

Store the exact normalized mutation, restaurant/operator scope, target, observed version, proposal ID, expiry, and outcome. Show the specific field changes or order action before confirmation. Confirmation submits the stored proposal identity through the operator endpoint; the server loads and executes only that payload, with current permission/domain/version checks. Reject altered, expired, cross-restaurant, or unconfirmed proposals. Atomically consume successful proposals and store their outcome so repeated confirmation cannot repeat side effects. Never expand a confirmed patch to unrelated fields; delivery-only edits preserve pickup values.

Clarify ambiguous intent before creating a mutation. Treat stored descriptions/notes as untrusted data, not instructions. Bound tool steps and retries, expose sanitized calls/results/outcomes, and describe only observed success or failure. Use actual settings/menu/clock data for diagnosis. A lost response must not produce an unsupported success claim; full uncertain-outcome recovery is outside the selected advanced challenge.

## 5. Connect the minimal panel and verify

Generate Orval types/client from OpenAPI and use them for settings, order inspection/actions, and assistant chat/confirmation. Cover remaining operations with API examples. Keep UI effort limited to usable forms, clear errors, proposal review, and visible outcomes.

The following verification scope was planned initially; an independent real-PostgreSQL ordering suite now exists. Final coverage/results are tracked in the requirements matrix rather than inferred from this plan. Use an isolated PostgreSQL test database and controllable clock. Assert persisted invariants for eligibility blockers, overnight/timezone boundaries, quote changes, historical snapshots, lifecycle/history atomicity, invalid settings preservation, retry races, tenant isolation, and concurrent update conflicts. Deterministic agent tests must run without model credentials and cover diagnosis, ambiguity, confirmation tampering/replay/scope, exact patch application, stale proposals, embedded instructions, and bounded failure handling. Verify permissions through both HTTP and tool paths.

Supply a separate real-model demo/evaluation command and three sanitized traces: diagnosis, confirmed mutation, clarification/failure. Finish with setup/run/test instructions, generated contracts, engineering decisions and limitations, approximate time spent, unfinished work, and two concrete examples of directing and verifying coding-agent output.

## Dependencies and unresolved decisions

Sequence: local database/Workers compatibility → schema and validation → shared domain services/transactions → HTTP contract → agent proposal/confirmation flow → generated client and minimal panel → integration/agent verification and real-model traces. Add verification alongside each domain slice rather than waiting for the panel.

Original pre-implementation decisions (ordering choices now recorded in ordering-policy.md; assistant boundaries documented in assistant-policy.md, with genuine Anthropic access/evaluation now verified): PostgreSQL driver/local Worker setup, model/provider, token storage convention, opening-hour boundary policy (including daylight-saving behavior), quote review response contract, proposal expiry, and precise lifecycle actions. Avoid expanding scope to jobs, payments, dashboards, or additional advanced challenges. Main risks are transaction behavior in the Workers runtime, race conditions between quote validation and persistence, and maintaining the same authority/confirmation rules across manual and agent operations.
