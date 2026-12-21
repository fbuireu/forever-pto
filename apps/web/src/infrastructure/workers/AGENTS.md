# apps/web/src/infrastructure/workers

The planner runs in the browser ([ADR 0001](../../../../../docs/adr/0001-planner-runs-in-the-browser.md)), and this
Web Worker keeps a full run off the main thread. Its other half is
[`useCalculationsWorker.ts`](../../ui/hooks/useCalculationsWorker.ts) in `@ui/hooks`, which spawns it, builds the
request and reads the reply: a change to [`types.ts`](./types.ts) changes both.

## The wire

- Every `Date` crosses as an ISO string by choice, not because structured clone needs it: the wire types are the
  explicit contract and [`utils/serializers.ts`](./utils/serializers.ts) is the only converter. A `Date` field added to
  a crossing domain type needs the serialiser and the wire type too, or it arrives as a string typed as a `Date`. The
  way back is `fromStoredInstant`, since this app wrote every string with `toISOString()`.
- `Metrics` is the one domain type reused verbatim, which is safe only while it carries no `Date`. `MetricsHoldNoDate`
  fails to compile, naming the field, the moment one is added.
- `SerializedSuggestion.metrics` is required because the pipeline measures both branches, its empty plan included.
  `deserializeSuggestion` does not check it; nothing else produces these messages.
- The outbound leg carries sealed unions and casts nothing. The inbound leg reads persisted storage, so `strategy`
  and `locale` stay `string` and `preferredMonths` `unknown`, each parsed by one predicate at the call site. The
  Strategy fallback is `DEFAULT_STRATEGY`, the filters store's initial value, so the two defaults cannot drift. Keep
  it at one predicate per untyped field rather than a validation layer.
- `Temporal` reaches this realm through the engine's explicit `temporal-polyfill` import
  ([ADR 0005](../../../../../docs/adr/0005-temporal-polyfill.md)).
- The handler posts exactly one message per request, `WORKER_ERROR` on a throw; the hook still installs `onerror`
  and `onmessageerror` because a worker that fails to load never reaches the handler.

## The hook's side

- One worker lives for the life of the hook, because a fresh one starts cold (JIT, cached `Intl` formatters). The
  handler is synchronous, so a run cannot be cancelled short of `terminate()`: a request made during a run is held,
  a later one replaces it, and only the latest reply is applied. Requests are numbered by a counter because a reused
  worker's replies are told apart by id alone. A worker that reports an error is terminated and the next request
  spawns a fresh one. The hook's cap rules are in [`../../ui/AGENTS.md`](../../ui/AGENTS.md).

## Testing

- `worker.test.ts` stubs `self` and imports `./worker` after the stubs for its registration side effect, with the
  mock `vi.hoisted` for the same reason.
- It mocks `runPlanningPipeline`, not the engine: the pipeline's behaviour is pinned against the real engine in
  [`pipeline.test.ts`](../../domain/calendar/pipeline.test.ts). The one rule asserted here is this side's: a Removed
  Day reaches the pipeline as `removedSuggestedDays` and never in `holidays`.
- The unplanned case sends `carryOverMonths: 3` and asserts the `Metrics` shape, because with `0` a hand-written
  calendar year of buckets would pass while the engine sizes them to the Planning Window.
