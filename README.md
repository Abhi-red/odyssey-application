# Odyssey

[GitHub repository](https://github.com/Abhi-red/odyssey-application)

Restaurant ordering backend and AI operations assistant assignment. This checkout
currently provides the stack and local infrastructure only. Business endpoints,
restaurant migrations/seeds, operator workflows, and real-model demos are pending.

## Prerequisites

- Node.js 24.16 or newer within the Node 24 line.
- pnpm 11.25 (`packageManager` pins the tool version).
- Docker Desktop with the Linux engine running and Docker Compose.
- Git for version control. No Cloudflare account is needed for local development.

## Install and run

```powershell
pnpm install --frozen-lockfile
pnpm setup:local
pnpm dev
```

`setup:local` preserves existing environment files, copies missing examples, starts
PostgreSQL services, checks both database connections, and generates the OpenAPI
contract and Orval client. It does not create business data yet. Development API:
http://localhost:8787; panel: http://localhost:5173. Run from the repository root.

The API exposes `/health`, `/health/database`, and its OpenAPI document. The panel
uses the generated client to display API readiness. Database readiness performs a
real PostgreSQL query through the Worker runtime and returns no credentials.

Development PostgreSQL binds to `127.0.0.1:54329`, database `odyssey`. Test PostgreSQL
binds separately to `127.0.0.1:54330`, database `odyssey_test`, with temporary storage.
Both use public local-only example credentials. No native PostgreSQL installation
or separate `psql` installation is needed; `docker compose exec postgres psql ...`
can access the bundled client. Development data persists in a Docker volume.

## Commands

```powershell
pnpm stack:check           # Tool/dependency checks; prints no credential values
pnpm db:check         # Real connections to development and test PostgreSQL
pnpm api:generate     # Hono/Zod OpenAPI export -> Orval fetch client
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test             # Current coverage is infrastructure only
pnpm build            # Worker dry-run bundle and Vite production build
pnpm check            # Combined checks; PostgreSQL must be running
pnpm browser:install  # Chromium, stored under ignored .cache/ms-playwright
pnpm smoke            # With pnpm dev running: browser -> API -> PostgreSQL check
pnpm db:stop          # Stop this project's containers, preserving dev data
```

Drizzle Kit is installed and configured; `db:generate` and `db:migrate` will be used
after business tables and migrations exist. The development database URL comes
from the root `.env`; migrations must never target the test database accidentally.
The setup integration test refuses any URL except the dedicated local test service.

The GitHub Actions workflow runs setup, generated-contract drift checks and the
combined checks on pushes and pull requests. It is configured here; no remote CI
run has been triggered or verified yet.

## Environment and AI access

Root `.env` is used by database commands; `apps/api/.dev.vars` supplies local Worker
bindings. Example files contain public local-only credentials and blank API keys.
Actual environment files, dependencies, browser binaries and build output are ignored.

AI SDK and the OpenAI provider are installed. A real-model run will additionally
need your OpenAI account/API key and an accessible model. No key is needed to install,
build, or run ordinary tests. Real-model integration and its evaluation command are
not implemented yet. Never commit an API key or paste one into project documentation.

## Repository layout and process

- `apps/api`: Hono on Cloudflare Workers, Wrangler and OpenAPI export.
- `apps/web`: React, Vite, Mantine and TanStack Query.
- `packages/db`: PostgreSQL/pg, Drizzle, drizzle-zod and Drizzle Kit.
- `packages/domain`: shared business-rule home and injectable clock interface.
- `packages/api-client`: generated OpenAPI contract and Orval client.
- `tests`: isolated real PostgreSQL infrastructure verification.

See `AGENTS.md` for team ownership and the documents in `docs/` for plans, audits,
and requirement evidence. Infrastructure tests do not certify ordering or AI behavior.
