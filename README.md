# Odyssey

[GitHub repository](https://github.com/Abhi-red/odyssey-application)

A configurable restaurant ordering backend with a minimal operator panel. The
ordering system is implemented; the AI operations assistant is the next phase.

## Install and run

Prerequisites: Node.js 24.16+ within Node 24, pnpm 11.25, Git, and Docker Desktop
with its Linux engine running. Local use needs no Cloudflare account or model key.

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
valid lifecycle actions. Use the demo restaurant selector to switch bearer tokens.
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

AI SDK and the OpenAI provider are installed, but assistant orchestration, explicit
operator-confirmation workflows, model evaluation and sanitized traces remain
unimplemented. Real-model runs will need an OpenAI key in local environment files;
never commit it.

## Architecture and policies

Drizzle models originate in `packages/db`. The `packages/domain` ordering service
owns validation, eligibility, pricing, snapshots, idempotency and lifecycle rules;
HTTP routes call it with restaurant scope derived from authentication. Future
assistant tools will call the same service. Node-only migrations/seeds are exported
separately from the Worker-safe database entry point.

All writes serialize on their restaurant row inside PostgreSQL transactions.
Settings, menu and order actions also require observed versions, returning 409 on
stale state. Order/history reads use a consistent snapshot. This favors a clear,
reliable assignment implementation over maximum per-restaurant write throughput.

See [ordering policies](docs/ordering-policy.md), [API examples](docs/ordering-api-examples.md),
[engineering note](docs/engineering-note.md), and [requirements evidence](docs/requirements-matrix.md).
Team roles and review gates are recorded in [AGENTS.md](AGENTS.md).
