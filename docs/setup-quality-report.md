# Setup quality report

Scope: stack/setup only. Application behavior, business-rule tests, database integration tests, model tests, and delivery certification are outside this setup milestone.

## Configuration delivered

- Flat ESLint configuration uses JavaScript and TypeScript recommended rules, browser globals for web code, Worker globals for API source, Node globals for configuration/scripts, React Hooks rules, and a React Refresh export warning. Type-aware correctness remains the responsibility of the separate TypeScript check; lint does not require building a project graph.
- Prettier uses single quotes, trailing commas, and LF line endings. Formatting is a separate check, without overlapping ESLint style rules.
- Build/cache/dependency outputs and generated code are excluded from lint/format review. Generated contracts must still compile and pass a regeneration drift check when contract generation exists. The lockfile is managed by pnpm and excluded from Prettier.

Root dependencies required: `eslint`, `@eslint/js`, `typescript-eslint`, `globals`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, and `prettier`. Root owns dependency/version selection and installation. Use mutually compatible releases with the chosen ESLint major.

Expected root commands: `eslint .`, `prettier --check .`, and `prettier --write .`, exposed through workspace scripts. Typecheck/build scripts must cover every workspace package. No custom stylistic lint rules or application tests are needed for trivial scaffolding.

## Verification state

**Executed independently after installation (Node v24.16.0):**

- `node node_modules/eslint/bin/eslint.js . --max-warnings 0`: final run passed, exit 0. Earlier runs identified the React entrypoint Fast Refresh warning and browser-cache vendor files. Configuration now exempts only the non-exporting `main.tsx` entrypoint from the refresh export rule and ignores dependency/cache/report output; Hooks rules remain active.
- `node node_modules/typescript/bin/tsc --noEmit -p <project>`: root `tsconfig.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.scripts.json`, `apps/web/tsconfig.json`, `packages/db/tsconfig.json`, and `packages/domain/tsconfig.json` each passed, exit 0.
- The same command for `packages/api-client/tsconfig.json` initially failed, exit 1: `orval.config.ts:10` specified unsupported `prettier` in `OutputOptions` (TS2353). Root removed the option; independent rerun passed, exit 0. All seven checked TypeScript projects now have passing independent results.
- `node node_modules/prettier/bin/prettier.cjs --check .`: failed, exit 1, identifying 19 unformatted files across scaffolding, plans, scripts, tests and OpenAPI. Root must format and rerun after generation settles. The original assignment and actual environment files are excluded; example environment files remain eligible.
- Formatting owned config/report files succeeded; explicitly supplying `.prettierignore` to Prettier also emitted a no-parser error (overall exit 1). The ignore file is plain text and does not need a Prettier parser. No source changes outside quality-owned files were made.

No dependency installation, build, browser, application test, or database setup command has been run by the quality owner. These checks validate setup only and do not certify business behavior.

**Reported by coordinator, not independently verified:** Node 24.16, npm 11.13, pnpm 11.25, Docker 29.7, Compose 5.4 are available; Docker engine is not running.

**Latest coordinator report, not independently verified:** dependencies installed and both development/test Docker services healthy. This supersedes the earlier engine-not-running report. Live Worker `/health` and `/health/database` both returned HTTP 200 with successful readiness; web port 5173 returned HTTP 200. `pnpm smoke` exited 0 using downloaded Chromium and observed UI/generated-client API readiness plus database readiness. `pnpm stack:check` exited 0, resolving every installed dependency.

Root's final `pnpm check` exited 0: all TypeScript projects, ESLint with zero warnings, formatting, one real PostgreSQL integration test in one file, Worker dry-run bundle, and Vite production build passed. The frozen offline dependency install exited 0. OpenAPI and generated-client hashes remained unchanged after regeneration. These results supersede the earlier formatting failure and pending combined-check status. They are coordinator execution evidence, separate from the independent static checks above. The PostgreSQL test verifies infrastructure connectivity/rollback, not business invariants.

**Remaining:** root handles final documentation formatting after all writers finish. No business schema/migrations exist yet. No serious unresolved setup fault was identified in the reviewed configuration/setup paths; this finding does not establish restaurant or assistant correctness. Application behavior and real-model verification remain future work.
