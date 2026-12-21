# apps/web/src/domain/calendar

## Couplings

- `types.ts` and `const.ts` import nothing, because the docs site reads them by relative path.
- `MAX_CARRY_OVER_MONTHS` is a domain bound, not a slider setting. The Holiday source fetches `year` and `year + 1`
  and nothing else, so a wider Planning Window would score its last months against a blank calendar, silently. The
  filters store clamps to it and `holidayDTO.create` derives its keep window from it, so they cannot part company.
- `measureBudget` is built on `resolveSelectedDays`, so the budget the planner shows cannot disagree with the
  Metrics. `usePlacedPlan` applies `resolveSelectedDays` again on purpose, so the Summary and the export read exactly
  the days the Metrics measured.
- `findBridges` turns the Holiday set back into `dayIndex` integers by splitting `getKey`'s string, month zero-based,
  so a change to `getKey`'s format moves every Holiday the Bridge search sees. `dayKey` under `metrics/` and the
  selector's `dayIndex` spell the same day two more ways, and every spelling ignores the time of day; every date the
  engine constructs is at local midnight because `getKey` memoises on `Date.getTime()`.
- The objective's `next` stage is not called `then`: Biome refuses it, because it would make the object a thenable.
- `reachableMonths` takes `today: Date | null`, and `null` makes every month reachable: the month pickers are
  prerendered, and a day read during render would be the build's, frozen into the `disabled` attributes hydration
  keeps.

## Traps

- `generateMetrics` must see exactly the Holiday list the engine planned against: the whole two-year set, unfiltered.
  Narrowing it to the Planning Window shortens every streak a Bridge was built on, so a Suggestion could measure
  below an Alternative it was ranked above. The placed-day test in `freeStreaks` is what keeps next year's Holidays
  from counting as the plan's own; a display filter belongs in the UI.
- `generateMetrics` requires `manualDays` and `removedSuggestedDays`, with no default. Without them the streaks run
  straight through the Manual Days, which the pseudo-Holidays make free, and Efficiency, Bonus Days and the
  distributions inflate by every Manual Day a stretch covers.
- `removedDays` reaches `getAvailableWorkdays` and nothing else. A Removed Day is a day the user will work, not a Free
  Day; passing it into `createHolidaySet` or `findBridges` would let a Bridge expand through it.
- The metrics `year` is passed in, not inferred: the Carry-over Months put placed days in `year + 1`, and the Holiday
  set spans both years and may be empty.
- An empty Holiday list is not a short circuit: a weekend is a Free Day, so a Friday still makes a Bridge. The
  pipeline stops only for no budget or an empty candidate set.
- `findBridges`'s own sort looks like the one line safe to delete. Every objective ranks the candidates itself, but a
  tie on every rank key falls to that order, so deleting it reshuffles the plan; `utils/helpers.test.ts` pins it with
  a fixture whose emission order differs from its sorted order.
- `findBridges` emits no duplicate candidate only while `BRIDGE_SEARCH.MIN_MULTI_DAY_SIZE` is above 1; at 1 the size
  loop re-emits the single day. The test asserts the constant beside the uniqueness case.
- `EFFICIENCY.BLOCK_MINIMUM` must stay the lowest floor any Strategy applies, because `findBridges` prunes there:
  lower a Strategy's floor alone and the prune silently drops what it wanted. The test pins the equality.
- `SAFETY_LIMIT` must stay far above any real free run. A reachable cap truncates real spans (a five-week shutdown
  entered as Custom Holidays), and the selector would count less than the Metrics measure. It cannot be bounded by
  the Planning Window either, since a span is meant to expand into next year's Holidays.
- `ALTERNATIVES.SEARCHED` sizes the search, and `maxAlternatives` only cuts the list it returns. The same search
  chooses the Suggestion, so sizing it by the caller would make the Suggestion depend on how many Alternatives the
  screen shows.
- Every Strategy ranks its plans by its own `aim` before Effective Days; ranking them all by Effective Days would make
  each Optimized with extra steps ([ADR 0020](../../../../../docs/adr/0020-strategies-are-objectives-over-the-marginal-gain.md)).
  Every Alternative carries the Strategy that found it, not the one the user chose.
- Leaving budget unspent is a correct outcome: a day that adds less than the floor is worse than a day kept.
- `METRICS.REST_BLOCK_SEPARATION_DAYS` and `METRICS.STREAK_SCAN_MARGIN_DAYS` share a value and move independently.
- With nothing placed, Max Work Streak and Worked Days per month are the whole calendar year still standing, not 0,
  as the glossary defines them.

## The caches

`utils/cache.ts` memoises date keys in a map that is never evicted and the Holiday set in one slot, so a second run
reuses the first run's Holidays unless something clears them, silently, because a stale set is structurally valid.
`runPlanningPipeline` opens with both clears, and nothing else in production calls them: the pipeline is the only
code that knows where a run begins, and a clear below it would evict a set the same run is still using
([ADR 0006](../../../../../docs/adr/0006-caller-owned-calculation-caches.md), as amended). The memo earns its keep
inside one `findPlanningCandidates` call, which builds the set three times from one list.

## Testing

- A suite whose subject reaches `getKey` or `createHolidaySet` calls `clearDateKeyCache()` and `clearHolidayCache()`
  in `beforeEach`, per `describe` rather than per file: a `describe` without its own runs against whatever Holiday set
  the block above left. Suites whose subject is `runPlanningPipeline`, the selector or anything under `metrics/` reach
  neither cache and need none.
- `strategies.test.ts` is the benchmark: the Spanish national calendar for 2026 through `runPlanningPipeline`,
  asserting what each Strategy is for rather than the dates it picks. A change to a tunable moves it.
