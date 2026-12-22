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

## Current provider and application verification

Ordering and assistant orchestration/chat/confirmation are implemented. Coordinator reports the final pnpm check after current changes passed: types, lint, formatting, 87 tests and both production builds. Three isolated browser workflows passed before the final provider-prompt-only changes, followed by a successful normal-dashboard read. Previous setup-only checks above are historical baseline evidence.

Anthropic is selected with AI_PROVIDER=anthropic, ANTHROPIC_API_KEY and optional ANTHROPIC_MODEL=claude-haiku-5-5. The replacement local key passed authentication; the genuine demo subsequently passed diagnosis, exact confirmed mutation, order cancellation and clarification. Actual sanitized traces are supplied. OpenAI compatibility remains available; its prior credit failure and the earlier invalid Anthropic key are historical. No billing changes or exact usage-cost claim is made.

Prior setup/ordering/assistant-baseline CI passed; Historical [CI run 51142292054](https://github.com/Abhi-red/odyssey-application/actions/runs/51142292054) passed for source f9f51c5300ff02c7e16706ecd2dfc3f39bcad946. The final PR head 062287d passed [source CI 51143623764](https://github.com/Abhi-red/odyssey-application/actions/runs/51143623764) and was merged through [PR #5](https://github.com/Abhi-red/odyssey-application/pull/5) as 17e94c9299b4cc867c87231727afb03d77044202. The coordinator verified the merged tree exactly matches that validated PR head. Subsequent handoff edits are documentation only; no new main-workflow result is claimed. Local deployment is supported; Hyperdrive/cloud deployment is optional and untested. See README and assistant-verification.md for commands, evidence and limitations.
