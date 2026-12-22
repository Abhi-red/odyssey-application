# Installed stack and setup status

Verified on Windows on 2026-12-21. This records infrastructure readiness, not
completion of the restaurant ordering or assistant features.

## Computer tools

| Tool                  | Verified version         | Result                                                           |
| --------------------- | ------------------------ | ---------------------------------------------------------------- |
| Node.js               | 24.16.0                  | Already installed                                                |
| npm                   | 11.13.0                  | Already installed                                                |
| pnpm                  | 11.25.0                  | Installed in the normal user npm folder; also available in Codex |
| Git                   | 2.55.0.windows.1         | Already installed                                                |
| Docker Desktop engine | 29.7.2                   | Already installed; started and verified                          |
| Docker Compose        | 5.4.0                    | Already installed                                                |
| PostgreSQL            | 17.12                    | Pulled PostgreSQL 17 Alpine image; two containers healthy        |
| Playwright Chromium   | 161.0.8219.4, build 1260 | Downloaded into ignored workspace cache; launched successfully   |

PostgreSQL and its `psql` client run in Docker. A second native database installation
is unnecessary. Project libraries and CLIs are installed in the pnpm workspace,
rather than globally; their versions are pinned in manifests and `pnpm-lock.yaml`.

## Project dependencies

| Area                | Installed versions                                                    |
| ------------------- | --------------------------------------------------------------------- |
| TypeScript          | 6.0.3, compatible with the selected ESLint tooling                    |
| API/runtime         | Hono 5.0.4; Wrangler 4.176.2; Workers types 5.20261217.1              |
| Validation/contract | Zod 4.6.7; @hono/zod-openapi 1.6.5; OpenAPI 3.1                       |
| Database            | pg 8.23.1; Drizzle ORM 0.45.4; drizzle-zod 0.8.3; Drizzle Kit 0.31.11 |
| Client generation   | Orval 8.55.0                                                          |
| Frontend            | React/React DOM 19.3.1; Vite 8.4.5; React Vite plugin 6.3.1           |
| UI/state            | Mantine core/hooks 9.9.1; TanStack Query 5.108.9                      |
| Time handling       | Luxon 3.7.2                                                           |
| AI                  | AI SDK 7.1.17; OpenAI provider 4.0.143; React integration 4.0.213     |
| Tests               | Vitest 5.1.2; Cloudflare Vitest plugin 1.13.2; Playwright 1.66.1      |
| Quality             | ESLint 10.17.0; typescript-eslint 8.77.0; Prettier 3.10.3             |

Relevant type packages, React lint plugins and tsx are installed too. Use
`pnpm stack:check` to check dependency resolution and computer tools again.

## Observed setup-baseline verification

- `pnpm install`: passed, all six workspace projects installed.
- `pnpm install --frozen-lockfile --offline`: passed using the pinned lockfile.
- `pnpm setup:local`: passed, environment examples copied and both real database
  connections verified; OpenAPI and Orval artifacts generated.
- `pnpm stack:check`: passed, installed tools and project dependencies resolved.
- `pnpm check`: passed: strict TypeScript, zero-warning lint, formatting, one real
  PostgreSQL infrastructure test, Worker dry-run bundle, and Vite production build.
- `pnpm api:generate`: passed; before/after SHA-256 comparison showed identical
  OpenAPI and client artifacts.
- `pnpm smoke`: passed in installed Chromium: panel rendered, generated API client
  returned readiness, and Worker queried PostgreSQL successfully.

Development services: web `http://localhost:5173`, API `http://localhost:8787`,
development PostgreSQL `127.0.0.1:54329`, isolated test PostgreSQL `127.0.0.1:54330`.
See the README for starting and stopping services.

## External access and remaining implementation

The AI provider and tool-calling integration are implemented. A local key is configured in ignored files; a genuine provider attempt returned HTTP429 credit_balance_exhausted. The user deferred successful model verification, so no further calls should occur under that deferral. Model inference is a hosted service, not a local installation.
The selected model is configurable; actual account/model access must be verified
when the user resumes the implemented real-model demonstration.

Prior setup and ordering remote CI passed; assistant-branch remote CI is pending push.
Hyperdrive is optional for future cloud deployment and is not needed for this
local setup. No Cloudflare account or deployment was used.

Since that setup baseline, business tables, migrations, deterministic restaurant seeds and ordering rules have been implemented; final ordering verification is tracked in the requirements matrix. Assistant orchestration and chat/confirmation are implemented with deterministic tests and browser evidence; successful real-model evaluation and the required genuine traces remain missing.
The baseline single infrastructure test does not establish business requirement coverage; the new ordering suite is audited separately.
