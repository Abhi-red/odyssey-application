# Engineering note

This is an incremental delivery, not the complete assignment. The implemented and tested slice is configurable ordering (§1) and concurrent updates; assistant integration, confirmation, deterministic agent tests, real-model evaluation and three sanitized traces remain unfinished. See the requirements matrix for evidence and outstanding items.

## Decisions and limitations

The required pnpm/TypeScript/Hono Worker/PostgreSQL/Drizzle/drizzle-zod/OpenAPI/Orval stack is retained. Business rules belong in a reusable domain service rather than endpoint-specific implementations. The minimum React panel is for manual settings/orders workflows; appearance carries no grading weight. [Ordering policy](ordering-policy.md) records the time, input, quote, lifecycle and concurrency assumptions, reviewed against implementation and passing ordering integration evidence.

The selected advanced challenge is concurrent updates. The implemented small-system policy serializes each restaurant's mutations through its database row and rejects stale observed versions rather than silently overwriting. It trades per-restaurant write throughput for simple ordering of menu/settings/submission/action changes; database transactions and uniqueness remain necessary. Automatic rejection and full uncertain-agent-outcome recovery are outside this selection.

## Coding-agent direction and verification examples

1. **Setup scope and database path.** The coordinator assigned bounded setup owners and required a Workers-compatible PostgreSQL path plus a distinct isolated test database. Audit review distinguished installed packages from runnable integration. Coordinator-reported `pnpm setup:local` and `pnpm smoke` passed, including the Worker SELECT 1 readiness query; inspected Compose/test guards separate localhost development and test databases. This verifies setup connectivity/isolation only, not business invariants.
2. **Migration dependency correction.** The coordinator required running the real setup path rather than accepting generated SQL on inspection. PostgreSQL returned 42830 because composite foreign keys preceded their referenced unique constraints. This directed the implementation owner to correct migration ordering so uniqueness exists before foreign-key creation. The coordinator subsequently reported successful setup applying both migrations/seeds and a passing full check with 36 ordering tests plus one infrastructure test. This ties the correction to actual PostgreSQL verification.

## Time and remaining work

Coordinator-observed elapsed time for the ordering slice is approximately 25–30 minutes, approximately 23:22–23:46 UTC on 2026-12-21. This is wall-clock time with concurrent agents, not summed person-hours; earlier setup time was not separately measured here. The assignment target is 1–2 working days. Ordering setup and full checks passed according to coordinator evidence; the real Chromium ordering workflow passed after correcting a customer-selector deselection bug without weakening assertions. The fixture-hours robustness rerun also passed 1/1; the coordinator reported the final combined-check rerun after the selector correction passed, including all 37 tests, TypeScript, lint, formatting and both builds. See ordering-verification.md for exact scope and limitations. Real-model credentials are unconfigured; no real-model evaluation has run. Remote CI has not run for this ordering slice. The earlier setup-only workflow passed: [setup CI](https://github.com/Abhi-red/odyssey-application/actions/runs/50924068826).
