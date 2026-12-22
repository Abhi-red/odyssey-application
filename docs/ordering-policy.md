# Ordering policy

This records the implemented ordering policy, reviewed against current source and passing real-PostgreSQL ordering tests reported by the coordinator. The [assignment](../backend_ai_agent_assignment_odyssey_v2.md) governs requirements. These choices resolve unspecified details; they do not establish correctness by themselves. Ordering and the concurrent-updates challenge are implemented; assistant capabilities and genuine Anthropic traces are also supplied. See assistant-verification.md for model evidence and concurrency-verification.md for the dedicated challenge audit.

## Eligibility and time

Weekly hours contain exactly mon through sun; each day is null (closed) or one {open, close} window in zero-padded HH:mm. Equal endpoints are invalid; close earlier than open means overnight. Windows are half-open: opening inclusive, closing exclusive. A fulfillment instant may fall in the previous day's overnight window, even when today's window is null.

Calculate ASAP as the injected clock instant plus preparation minutes, then interpret that instant in the configured IANA timezone. Eligibility depends on fulfillment time, not merely order time. Timezone conversion uses the runtime's IANA timezone data: adding preparation time is elapsed-time arithmetic, while hours use local wall time. During a DST repeated hour, either matching local wall time is within the window; nonexistent local instants never arise from instant conversion. Tests should verify timezone/date boundaries, overnight spillover and closing-edge exclusion.

Accepting-orders gates new quotes/orders while existing orders remain manageable. Pickup/delivery switches and minimum subtotals are independent; delivery fees apply only to delivery. Auto-accept controls initial pending versus accepted state. Invalid settings changes preserve the entire previous valid configuration.

## Money, input and quote review

Store and calculate integer cents using server menu prices. Quantities are integers 1–100 and a request contains at most 100 lines. Reject empty orders, unavailable/foreign items and ineligible fulfillment. Duplicate menu item IDs are rejected; combine quantity for an item in one line. Reject unsafe arithmetic rather than persisting invalid totals.

Submission revalidates current menu/settings and recomputes fulfillment using the current clock. Changed quoted total requires a review conflict and a new quote; no automatic changed-total acceptance. If offsetting item/fee edits leave the total unchanged, submission proceeds and snapshots current prices/fees, consistent with the assignment total-based review trigger. Quote IDs and customer/item IDs are restaurant-scoped. Submitted orders snapshot item names, unit prices, fees and totals, so live edits cannot rewrite history.

Retry identity is scoped by authenticated restaurant and key and bound to quoteId. The same identity/input returns the original order even if current settings have changed; a different quoteId conflicts. Retry identities are reserved only by committed orders. Failed prevalidation, eligibility or quote-review attempts create no order and leave the key unreserved; a later successful attempt may use that key. Payload conflicts apply to already committed submissions, not retained records of failed attempts. Quote IDs represent immutable server-stored input; if submission later accepts extra fields, those fields must also enter the retry comparison.

## Lifecycle and concurrency

| Current status                 | Allowed action → next status                             |
| ------------------------------ | -------------------------------------------------------- |
| pending                        | accept → accepted; reject → rejected; cancel → cancelled |
| accepted                       | start_preparing → preparing; cancel → cancelled          |
| preparing                      | mark_ready → ready; cancel → cancelled                   |
| ready                          | complete → completed; cancel → cancelled                 |
| completed, cancelled, rejected | none (terminal)                                          |

Clients submit actions, never arbitrary status assignments. Persist order state and history in one transaction. Settings and orders expose an observed version; stale updates return an actionable conflict with current version and a refresh/review instruction.

The implemented transaction policy locks the authenticated restaurant row for every mutation/submission, then revalidates within that transaction. This serializes local restaurant writes while allowing independent restaurants to progress. It favors a small, reviewable implementation over maximum throughput. Every writer, including menu/settings changes and lifecycle actions, must follow the lock protocol. Version checks must occur after lock acquisition; repeatable reads must not retain stale state. Database uniqueness must still enforce retry identity. Inspection/tests must substantiate these properties before certification.

## Scope and seed

Resolve restaurant authority exclusively from server-mapped demo bearer tokens. Route/body/quote/customer/item/order IDs never establish permission. All lists, detail/history reads and writes stay scoped, including nested records. Seed exactly two deterministic demo restaurants with differing configurations, menu/customers and historical orders; local example tokens are intentionally public demo access, never production credentials.

## Audit checkpoints

Inspect Drizzle-origin models/migrations, deterministic setup/seed and complete generated contract. Then exercise all ten settings, invalid-update atomicity, clock boundaries, current-rule quote review, immutable snapshots, lifecycle/history atomicity, retries and cross-restaurant reads/writes against isolated real PostgreSQL. Race same-version settings and order writes and concurrent same-key submissions. Verify HTTP authentication and panel behavior independently of domain tests. Record observed code/results and remaining gaps in the requirements matrix; assistant testing cannot be inferred from ordering success.
