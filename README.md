# Odyssey

[GitHub repository](https://github.com/Abhi-red/odyssey-application)

A configurable restaurant ordering backend and AI operations assistant with a
minimal operator panel. Ordering and assistant orchestration are implemented;
genuine Anthropic evaluation passed with claude-haiku-5-5 and sanitized traces are supplied. Current checks pass 91 tests, type/lint/format checks and both builds; the final isolated browser rerun passed all six workflows.

The [final deliverables checklist](docs/final-deliverables-checklist.md) maps every mandatory item to evidence. [Source CI](https://github.com/Abhi-red/odyssey-application/actions/runs/51143623764) passed for PR head 062287d before [PR #5](https://github.com/Abhi-red/odyssey-application/pull/5) was merged. The complete application is now on main; this handoff update changes documentation only.

## Get the complete application

[PR #5](https://github.com/Abhi-red/odyssey-application/pull/5) was merged into
`main` as `17e94c9299b4cc867c87231727afb03d77044202`. Clone `main` to review and run
the complete application. The merged tree was verified identical to the CI-validated PR head; no later main-workflow result is claimed here. No deployment was performed.

```powershell
git clone --branch main https://github.com/Abhi-red/odyssey-application.git
cd odyssey-application
```

For an existing clone:

```powershell
git fetch origin
git switch main
git pull --ff-only origin main
```

## Install and run

Prerequisites: Node.js 24.16+ within Node 24, pnpm 11.25, Git, and Docker Desktop
with its Linux engine running. Local ordering and ordinary tests need no Cloudflare
account or model key. Live assistant chat requires access/credits for the selected provider; Anthropic is the default, with OpenAI compatibility retained.

```powershell
pnpm install --frozen-lockfile
pnpm setup:local
pnpm dev
```

Open http://localhost:5173. The API runs at http://localhost:8787 and publishes
its contract at http://localhost:8787/openapi.json.

`setup:local` creates missing environment files, starts the two PostgreSQL services,
checks connectivity, applies Drizzle migrations, seeds two restaurants with menus,
customers and historical orders, and generates the OpenAPI contract and Orval
client. Repeating setup preserves existing operator changes and orders.

The panel supports editing all ten ordering settings, creating/updating menu items,
reviewing quotes, submitting orders, and inspecting order snapshots/history and
valid lifecycle actions. The Assistant tab supports live-data diagnosis, scoped
conversations, settings/order proposals, explicit confirmation, and tool/outcome
inspection. Use the demo restaurant selector to switch bearer tokens.
Additional customer/menu operations are documented as API examples.

## Demo credentials

| Restaurant      | Demo bearer token     | Starting configuration                                           |
| --------------- | --------------------- | ---------------------------------------------------------------- |
| Odyssey Kitchen | `demo-restaurant-one` | Europe/Berlin; pickup and delivery; manual acceptance            |
| Harbour Bowl    | `demo-restaurant-two` | America/New_York; pickup enabled, delivery disabled; auto-accept |

These are public local demo tokens. Each token maps server-side to one restaurant;
request IDs never grant access to another restaurant. The demo observes real local
opening hours, so quote creation may be rejected at the current time. Change hours
and preparation time through Settings to explore eligibility.

## Commands

```powershell
pnpm stack:check      # Installed tools and dependency resolution
pnpm db:check         # Verify development/test PostgreSQL connections
pnpm db:generate      # Generate a migration after changing Drizzle models
pnpm db:migrate       # Apply development database migrations
pnpm db:seed          # Repeatable, non-resetting demo seed
pnpm api:generate     # Export OpenAPI and regenerate the Orval client
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test             # Real PostgreSQL ordering/assistant + credential-free SDK tests
pnpm build            # Worker dry-run bundle and Vite production build
pnpm check            # Types, lint, formatting, tests, builds
pnpm browser:install  # Download Chromium into ignored workspace cache
pnpm test:browser     # Isolated Worker + panel + PostgreSQL browser test
pnpm assistant:demo --confirm-demo # Separate genuine-model evaluation; needs API credits
pnpm smoke            # Readiness smoke check with pnpm dev running
pnpm db:stop          # Stop project containers, preserving development data
```

Run commands from the repository root. Ordinary tests use no model credentials.
`pnpm test:browser` starts its own Worker on 8788 and Vite on 5174 and stops them
afterward; neither port may already be in use. Run it after `pnpm test`, since both
use the same dedicated test database. Browser fixtures change only that database.

The GitHub Actions workflow runs setup, contract-drift checks, the combined checks,
and the browser workflow on pushes and pull requests. Local check results and
remote CI status are separate evidence.

## Database and environment

Development PostgreSQL binds to `127.0.0.1:54329`, database `odyssey`, with a persistent
Docker volume. Tests use separate `127.0.0.1:54330`, database `odyssey_test`, with
volatile storage. PostgreSQL and psql run in Docker; no native install is required.
Tests refuse the development database and use committed fixtures with an injected
clock, including separate sessions for concurrent operations.

Root `.env` configures database scripts; `apps/api/.dev.vars` configures the local
Worker. `.env.example` and `.dev.vars.example` contain public local credentials.
Actual environment files, browser binaries, dependencies and builds are ignored.
Browser tests generate an ignored `.dev.vars.smoke` bound only to the test database.

For live chat, configure the provider in ignored `apps/api/.dev.vars`; for the
separate evaluation command use the ignored root `.env`:

```dotenv
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-local-key
ANTHROPIC_MODEL=claude-haiku-5-5
```

Anthropic is an allowed provider choice under the assignment. The default model
ID is documented by [Anthropic](https://platform.claude.com/docs/en/models/haiku-5-5/overview).
Keep the actual key local; never commit it. Existing Anthropic credits are being
used without purchases, auto-reload changes or billing changes. Successful live evaluation is recorded separately in docs/assistant-verification.md.

OpenAI compatibility is retained with `AI_PROVIDER=openai`, `OPENAI_API_KEY` and
`OPENAI_MODEL` (default `gpt-6.1-terra`). Its earlier genuine attempt returned
`429 credit_balance_exhausted`; successful OpenAI verification was deferred.
Anthropic evaluation now passed with claude-haiku-5-5 after replacing an invalid local key. Genuine traces cover diagnosis, exact confirmed settings changes, order cancellation and clarification. The historical authentication failure remains recorded separately. No provider fallback spends another provider's credits silently. Exact model usage cost was not measured; no purchases or billing changes were made.

`pnpm assistant:demo --confirm-demo` uses only the guarded test database and real
provider calls. It checks actual diagnosis, exact settings proposal/confirmation,
order cancellation, and clarification, then writes sanitized JSON traces. The
flag explicitly authorizes only the fixture operations after their exact payloads
are independently checked by the demo harness; it is not model-generated approval.
Do not run this command concurrently with ordinary tests or browser tests.
Genuine traces are in `traces/diagnosis.json`, `traces/confirmed-mutation.json`, `traces/order-management.json` and `traces/clarification.json`. The historical `traces/provider-failure.json` records the earlier authentication failure.

All ordinary tests inject scripted model responses or a fake HTTP transport, never
call a real model, and assert PostgreSQL state and outcomes. Browser tests explicitly
clear provider credentials and verify missing-configuration behavior without cost.

## Architecture and policies

Drizzle models originate in `packages/db`. The `packages/domain` ordering service
owns validation, eligibility, pricing, snapshots, idempotency and lifecycle rules;
HTTP routes and assistant tools call it with restaurant scope derived from
authentication. Node-only migrations/seeds are exported
separately from the Worker-safe database entry point.

All writes serialize on their restaurant row inside PostgreSQL transactions.
Settings, menu and order actions also require observed versions, returning 409 on
stale state. Order/history reads use a consistent snapshot. This favors a clear,
reliable assignment implementation over maximum per-restaurant write throughput.

Assistant tools can inspect, diagnose, clarify and create proposals; no tool can
confirm or execute a mutation. A separate authenticated confirmation endpoint loads
the exact stored proposal, revalidates current rules/version, and commits the domain
mutation and saved outcome in one transaction. Proposals expire after ten minutes;
stale proposals require a new review. Confirmation replay returns the saved outcome.
Model execution has a six-round/twelve-call cap, per-tool limits, a thirty-second
model/tool deadline, and bounded PostgreSQL lock/statement waits.

See [ordering policies](docs/ordering-policy.md), [API examples](docs/ordering-api-examples.md),
[engineering note](docs/engineering-note.md), and [requirements evidence](docs/requirements-matrix.md).
Assistant tool boundaries are in [assistant policy](docs/assistant-policy.md); the selected advanced challenge is audited in [concurrency verification](docs/concurrency-verification.md).
The six required verification scenarios and fresh-source reproduction scope are mapped in [Step 4 verification](docs/step4-verification.md). Team roles and review gates are recorded in [AGENTS.md](AGENTS.md).
