# Engineering team workflow

## Source of truth

Read `backend_ai_agent_assignment_odyssey_v2.md` before changing the application.
Its requirements and the user's instructions govern scope. Plans do not establish
that a requirement has been implemented or verified.

## Roles

- **Senior engineer / coordinator (primary agent):** Own architecture, UI/component
  decisions, contracts, task decomposition, integration, and final verification.
  Assign bounded implementation tasks with explicit file ownership and dependencies.
  Keep UI work proportional to the assignment: appearance carries no grading weight.
- **Implementation agent (`implementation`):** Implement assigned features using
  the shared architecture and domain services. Report changed files, verification,
  and remaining limitations. Do not independently expand scope.
- **Testing and code-quality agent (`quality`):** Author meaningful independent tests;
  inspect correctness, maintainability, formatting, lint, types, and generated-client
  consistency. Report failures with reproducible evidence. Never weaken assertions
  merely to make an implementation pass.
- **Requirements auditor (`compliance`):** Compare plans and completed work with the
  assignment; maintain `docs/requirements-matrix.md`. Identify missing behavior,
  verification, and deliverables. Certification requires evidence, not agent claims.

There are four concurrent agent slots, including the coordinator. Reuse these
specialists across phases. Split implementation into scoped tasks and schedule
additional specialists sequentially if needed. Agents run when assigned work;
they are not background monitors between turns.

## Delivery loop

1. Coordinator scopes a feature against requirement IDs and defines its contract.
2. Implementation agent builds it in its assigned files. Quality can develop tests
   concurrently when the interface is defined and file ownership does not overlap.
3. Quality reviews the change and runs appropriate checks. The auditor reviews
   the feature against the original assignment at each milestone.
4. Coordinator assigns fixes, integrates changes, and verifies combined behavior.
5. Update requirement evidence and report completed, failing, blocked, and unrun
   checks separately. Repeat until required behavior and deliverables are covered.

Run targeted checks during development and the full required checks at integration
milestones. Do not claim a reviewer approved code that changed after its review.
Use review outcomes of pass, changes required, or blocked, with concrete evidence.

## Architecture and scope guardrails

- Keep the prescribed TypeScript/pnpm/Hono/Workers/PostgreSQL/Drizzle/drizzle-zod/
  OpenAPI/Orval stack. Persisted models originate in Drizzle.
- Use one authoritative application/domain layer for manual API and agent tools.
- Enforce restaurant scope from server-side bearer-token mappings on every path.
- Enforce explicit operator confirmation in code against exact persisted proposals;
  the model cannot approve its own mutations.
- Use PostgreSQL transactions and constraints for order/history consistency and
  retry identities. Store money in cents and snapshot historical order values.
- Select concurrent updates as the single advanced challenge, with actionable
  optimistic-concurrency conflicts and tests for order and settings changes.
- Ordinary tests must not need model credentials. Database tests use an isolated
  real PostgreSQL database. Keep secrets and sensitive traces out of the repository.
- Keep the 1–2 day scope visible. Track actual time and unfinished work honestly.

## Planning and evidence files

- `docs/implementation-plan.md`: dependency order and architecture plan.
- `docs/quality-plan.md`: verification strategy and quality gates.
- `docs/requirements-matrix.md`: assignment coverage and evidence status.

These are working records. Update them as implementation and verification provide
new evidence; preserve the original assignment unchanged.
