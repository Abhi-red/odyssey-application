# Independent ordering test cases

`ordering.integration.test.ts` uses real committed PostgreSQL state, fixed
instants, and two authorized restaurant scopes. This checklist describes coverage;
it does not establish execution results. The quality owner's initial runtime run
was blocked at migration by sandbox localhost timeout, with all cases skipped.
The coordinator subsequently reported all 36 ordering cases passing against real
PostgreSQL, plus the separate infrastructure test. Independent root TypeScript,
test ESLint and test formatting checks also passed. Runtime success is attributed
to the coordinator's elevated execution; the quality owner's sandbox connection
remained blocked.

- Each of ten settings changes observable ordering behavior; invalid patches
  preserve settings and version.
- Eligibility uses now plus preparation time, local timezone, half-open opening
  boundaries and previous-day overnight windows. Include DST transitions.
- Server money uses integer cents; quantities and unavailable/foreign items reject.
- Submission revalidates prices, fees, availability, minimums, switches and hours.
  Price changes require review; historical names, prices and fees remain frozen.
- Same retry key/quote produces one order/history even with simultaneous retries;
  another quote conflicts. Invalid actions leave persisted state/history unchanged.
- Lifecycle follows every allowed edge and terminal states remain immutable.
- Competing settings updates and order actions from distinct pooled connections
  commit one winner, return one conflict, advance version once and record one event.
- Both scopes, nested customer/item/quote/order IDs, absent/invalid bearer tokens,
  and HTTP endpoints enforce restaurant authority; denied requests change no state.
- A successful HTTP quote/submission/retry/action/read roundtrip preserves snapshot
  totals and coherent history. Malformed JSON returns 400; stale HTTP mutations
  return 409 with current version and an actionable refresh instruction.
- An unchanged total after offsetting item/fee repricing follows the documented
  total-only review policy and snapshots the current component amounts.

No AI tests or application implementation are owned by this task.
