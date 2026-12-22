# Odyssey

A configurable restaurant ordering backend with an AI operations assistant and a basic web panel.

**Verification:** 91 automated tests and six browser workflows passed, including setup, types, lint, formatting, builds and generated-contract checks. [Verified main CI](https://github.com/Abhi-red/odyssey-application/actions/runs/51148917773). The genuine Claude evaluation and traces are included below.

## Features

| Assignment section                        | Implemented behavior                                                                                                                                                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Configurable ordering**              | Restaurants, menu items, customers, quotes, orders and history. Server-calculated integer-cent prices, current-rule revalidation, price-change review, historical snapshots, retry-safe submission and valid lifecycle actions.   |
| **2. AI operations assistant**            | Diagnose actual ordering blockers, propose precise settings changes, inspect orders and propose cancellation. Ambiguous requests ask for clarification. Tool calls, results and operation outcomes are inspectable.               |
| **3. Concurrent updates**                 | Settings and order updates require the version the operator reviewed. Competing writes produce one winner and an actionable conflict. Stale AI proposals need a new proposal and fresh confirmation.                              |
| **4. Minimal interface and verification** | Settings, menu, quoted ordering, order details/history/actions, assistant chat, exact before/after proposal review and Confirm/Reject controls. Tested tenant switching, failures, refresh recovery and pending-request behavior. |

Restaurant authority comes from server-mapped demo bearer tokens. Manual operations and AI tools use the same domain rules. **The model cannot approve or execute its own mutations:** a separate operator confirmation applies only the exact persisted proposal.

### All ten ordering settings

| Setting                   | Backend effect                                                        |
| ------------------------- | --------------------------------------------------------------------- |
| Accepting orders          | Blocks new orders; existing orders remain manageable.                 |
| Pickup enabled            | Controls pickup independently.                                        |
| Delivery enabled          | Controls delivery independently.                                      |
| Restaurant timezone       | Uses the IANA timezone for fulfillment hours.                         |
| Weekly opening hours      | Supports closed days and one daily window, including overnight hours. |
| Preparation time          | Determines earliest ASAP fulfillment.                                 |
| Pickup minimum subtotal   | Applies the pickup threshold before fees.                             |
| Delivery minimum subtotal | Applies the separate delivery threshold before fees.                  |
| Delivery fee              | Applies only to delivery and is preserved in order snapshots.         |
| Auto-accept               | Starts new orders as pending or accepted.                             |

## Run locally

Prerequisites: **Node.js 24.16+ within Node 24, pnpm 11.25, Git and Docker Desktop with its Linux engine running.** Local ordering and ordinary tests need no Cloudflare account or model API key.

```powershell
git clone --branch main https://github.com/Abhi-red/odyssey-application.git
cd odyssey-application
pnpm install --frozen-lockfile
pnpm setup:local
pnpm dev
```

- **Web panel:** http://localhost:5173
- **API:** http://localhost:8787
- **OpenAPI:** http://localhost:8787/openapi.json

Setup creates missing local environment files, starts PostgreSQL, runs migrations, seeds two restaurants with menus/customers/historical orders, and generates the frontend client. Repeating setup preserves existing operator changes and orders.

### Try the panel

1. Select a demo restaurant. Each selection uses a separate server-scoped bearer token.
2. Open **Settings** to change availability, hours, minimums and fees; use **Menu** to manage items.
3. In **Orders**, choose a customer and items, obtain a quote, review it and submit. Inspect the resulting snapshot/history and available actions.
4. In **Assistant**, diagnose delivery or request a change. Review the exact proposal before selecting **Confirm and apply** or **Reject proposal**.

| Restaurant      | Demo bearer token     | Initial configuration                              |
| --------------- | --------------------- | -------------------------------------------------- |
| Odyssey Kitchen | `demo-restaurant-one` | Europe/Berlin; pickup/delivery; manual acceptance. |
| Harbour Bowl    | `demo-restaurant-two` | America/New_York; pickup only; auto-accept.        |

These are public local demo tokens. The demo uses real opening hours: adjust hours/preparation in Settings if the current fulfillment time is closed. Customer and other API operations have [copyable examples](docs/ordering-api-examples.md).

## Configure live AI chat

**Tested provider/model:** Anthropic Messages API through AI SDK, `claude-haiku-5-5`.

Set these values in both ignored local files: root `.env` for the model demo and `apps/api/.dev.vars` for the Worker. Restart the API after changing its environment.

```dotenv
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-local-key
ANTHROPIC_MODEL=claude-haiku-5-5
```

Keep the actual key local. Live calls consume provider credits; ordinary tests do not. OpenAI compatibility is available with `AI_PROVIDER=openai`, `OPENAI_API_KEY` and `OPENAI_MODEL` (default `gpt-6.1-terra`); successful real-model verification used Anthropic.

## Run verification

With Docker running, execute from the repository root:

```powershell
pnpm check            # Types, lint, formatting, 91 tests and both builds
pnpm browser:install  # Install Chromium once into the ignored local cache
pnpm test:browser     # Six browser workflows using isolated PostgreSQL
```

The ordinary tests use real PostgreSQL with scripted models or injected fake SDK transports. No external model calls or model credentials are required. Run ordinary and browser suites **sequentially** because they share the dedicated test database.

| Environment | Address                        | Storage                                            |
| ----------- | ------------------------------ | -------------------------------------------------- |
| Development | `127.0.0.1:54329/odyssey`      | Persistent Docker volume.                          |
| Tests       | `127.0.0.1:54330/odyssey_test` | Separate PostgreSQL service with volatile storage. |

Test guards reject the development database. Browser tests start their own Worker on **8788** and panel on **5174**, clear Worker model credentials and stop those servers afterward. These ports must be free.

The six published verification scenarios are covered: eligibility blockers and actual diagnosis; changes after quoting; retry safety; cross-restaurant isolation; ambiguity/unconfirmed/exactly confirmed changes; and honest tool failure handling. Assertions check persisted state and invariants. [Scenario-to-test mapping](docs/step4-verification.md).

### Separate genuine-model evaluation

```powershell
pnpm assistant:demo --confirm-demo
```

This command uses the isolated test database and real provider credits. It checks diagnosis, the exact delivery minimum **€20** and fee **€3.50** change with pickup preserved, order inspection/cancellation, and clarification. The flag explicitly confirms only independently checked fixture operations. Run it separately from ordinary/browser tests.

Existing genuine results: [diagnosis](traces/diagnosis.json), [confirmed settings change](traces/confirmed-mutation.json), [order cancellation](traces/order-management.json), [clarification](traces/clarification.json). Browser chat uses a clearly labeled scripted model with real orchestration/PostgreSQL; genuine model behavior is evidenced by these separate traces.

## Deliverables: where to find everything

| Deliverable                                            | File or folder                                                                                                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup, run and test instructions                       | This README.                                                                                                                                                                            |
| Schema, migrations and seed data                       | [Drizzle schema](packages/db/src/schema.ts), [migrations](packages/db/migrations), [two-restaurant seed data](packages/db/src/setup.ts).                                                |
| Generated contracts                                    | [OpenAPI](packages/api-client/openapi.json), [Orval-generated client/types](packages/api-client/src/generated/odyssey.ts).                                                              |
| Tests and database isolation                           | [Integration/SDK tests](tests), [browser tests](e2e), [database guard](tests/helpers/ordering-database.ts), [Compose services](compose.yaml).                                           |
| Genuine agent traces                                   | [Diagnosis](traces/diagnosis.json), [confirmed mutation](traces/confirmed-mutation.json), [clarification](traces/clarification.json), [order management](traces/order-management.json). |
| Decisions, limitations, time and coding-agent examples | [Short engineering note](docs/engineering-note.md). **Approximate total: 3 hours**, provided by the project owner.                                                                      |
| Assumptions and business policies                      | [Ordering policy](docs/ordering-policy.md), [assistant policy](docs/assistant-policy.md).                                                                                               |
| Complete fulfillment/evidence checklist                | [Final deliverables checklist](docs/final-deliverables-checklist.md).                                                                                                                   |

## Two concrete coding-agent examples

These summarize the coordinator's instructions and the independent verification of the resulting code. The [engineering note](docs/engineering-note.md#coding-agent-direction-and-verification) provides the details.

### 1. Concurrent updates and safe proposal recovery

- **Direction:** Ask the implementation agent to prevent competing settings/order updates from silently overwriting one another, and require a new proposal when an AI proposal's observed state becomes stale.
- **Agent output:** Reviewed the shared transaction/version checks and improved stale-confirmation errors with `requiresNewProposal`, while preserving the exact stored proposal.
- **Verification:** The quality agent added [independent-connection HTTP race tests](tests/assistant.integration.test.ts). They assert one successful writer, one conflict, the complete persisted winner, coherent history and no silent proposal rebasing. These cases passed within the recorded 91-test check.

### 2. Preserve operator work and keep quotes consistent

- **Direction:** Ask the implementation agent to retain chat/drafts and saved outcomes after refresh failures, and lock cart inputs while a quote or order submission is pending.
- **Agent output:** Cached-data recovery, immediate display of confirmed outcomes, separate refresh warnings and disabled in-flight cart inputs.
- **Verification:** The quality agent added [chat/refresh recovery](e2e/assistant-chat.spec.ts) and [pending cart](e2e/ordering-interaction.spec.ts) browser cases. They exercise actual orchestration/HTTP/PostgreSQL paths and assert the saved state; the complete six-workflow browser run passed. Scripted chat is identified explicitly and makes no live model call.

### Useful maintenance commands

```powershell
pnpm api:generate  # Regenerate OpenAPI and the frontend client
pnpm db:migrate    # Apply development migrations
pnpm db:seed       # Repeatable seed without resetting operator data
pnpm db:check      # Verify both database connections
pnpm stack:check   # Check installed tools and dependencies
pnpm smoke         # Readiness check while pnpm dev is running
pnpm db:stop       # Stop containers, preserving development data
```

## Engineering summary and limits

The stack is TypeScript, pnpm, Hono on Cloudflare Workers, PostgreSQL, Drizzle/drizzle-zod, OpenAPI/Orval, React/Mantine and AI SDK. Drizzle owns persisted models; one domain layer owns eligibility, prices, snapshots, lifecycle and retries.

Money is EUR integer cents; ordering is ASAP-only. Opening windows are opening-inclusive/closing-exclusive, with overnight and DST behavior documented and tested. Changed quoted totals require a new review. Proposals expire after ten minutes and are never silently rebased. Writes serialize per restaurant, favoring clarity over maximum throughput. Model execution and database waits are bounded.

Local deployment is supported. Production hosting/load testing and the two unselected advanced challenges are outside scope. Model output remains probabilistic; passing examples do not establish correctness for every possible input. Real API keys and environment files are ignored; example PostgreSQL passwords and demo tokens are public local-development values.
