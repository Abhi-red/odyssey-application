# Odyssey

[GitHub repository](https://github.com/Abhi-red/odyssey-application)

A configurable restaurant ordering backend and AI operations assistant with a
minimal operator panel. Ordering and assistant orchestration are implemented;
successful real-model evaluation remains pending API credits.

## Install and run

Prerequisites: Node.js 24.16+ within Node 24, pnpm 11.25, Git, and Docker Desktop
with its Linux engine running. Local ordering and ordinary tests need no Cloudflare
account or model key. Live assistant chat requires a funded OpenAI API account.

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
pnpm test             # Real PostgreSQL ordering + infrastructure tests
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

For live chat, set `OPENAI_API_KEY` and optionally `OPENAI_MODEL` in the ignored
`apps/api/.dev.vars` file. For the separate evaluation command, set them in root
`.env`. The default requested model is `gpt-6.1-terra`, using the Responses API.
Successful behavior with this model has not yet been established: the genuine
attempt returned `429 credit_balance_exhausted`. The user deferred successful
real-model verification. Never commit an API key.

`pnpm assistant:demo --confirm-demo` uses only the guarded test database and real
provider calls. It checks actual diagnosis, exact settings proposal/confirmation,
order cancellation, and clarification, then writes sanitized JSON traces. The
flag explicitly authorizes only the fixture operations after their exact payloads
are independently checked by the demo harness; it is not model-generated approval.
Do not run this command concurrently with ordinary tests or browser tests.
Required successful-model traces are still pending; `traces/provider-failure.json`
records only the observed genuine provider error and does not substitute for them.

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
Assistant tool boundaries and remaining evidence are in [assistant policy](docs/assistant-policy.md).
Team roles and review gates are recorded in [AGENTS.md](AGENTS.md).
