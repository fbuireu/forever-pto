# apps/web/src/ui/modules/pages/planner

The planner screen. Nothing here computes a Suggestion: `CalendarList.tsx` asks the Web Worker for the plan and every
other component reads it from the holidays store.

## Calculation

- Only `CalendarList.tsx` triggers a calculation, and only while the store's `holidaysKey` names the filters on
  screen (`holidaysKeyOf`): without that gate a year change plans once on the previous year's Holidays, and a reload
  on the persisted ones. The Troubleshooting page is the one other caller, on the main thread. Both reach
  `runPlanningPipeline`, which clears the caches ([ADR 0006](../../../../../../../docs/adr/0006-caller-owned-calculation-caches.md)).
- When its gate (`ptoDays > 0`, Holidays and months present) closes while a Suggestion stands, `CalendarList` clears
  the plan, because `fetchHolidays` writes only Holidays and a Country whose Holidays fail would keep the previous
  plan painted. The Suggestion condition keeps a cold load from marking the store calculated. The pipeline does not
  need the `holidays.length > 0` term, but removing it moves this clear too.
- It prunes Manual and Removed Days when the year or Carry-over Months change, before the calculation effect, because
  `measureBudget` counts every Manual Day, inside the window or not.
- While a run is in flight a day click answers `PLAN_IN_FLIGHT` before the store: the grid's `pointer-events-none`
  stops the mouse, not Enter or Space. Without it a removal is discarded when the plan lands, and a Manual Day added
  mid-run sits beside a plan that spent the full budget without it. The `Calendar`'s own `disabled` prop is not the
  guard, because a focused button that becomes disabled drops focus to `<body>` on every recalculation.
- The Summary renders only when the store's `planKey` matches the filters on screen. A budget or Strategy change
  keeps the key, so the charts do not blank while those recalculate.
- `ManagementBar` tells "no plan" from "loading": `isSettledEmpty` needs `hasCalculated` because `isCalculating` is a
  worker-only flag the Holiday fetch never raises, so the cold load would otherwise qualify.
- `usePlanReadout` freezes the Remaining Budget during a run so it does not drop to zero on every round trip, and
  `usePlacedPlan` is the half without the `isCalculating` subscription. Anything that wants the days spent takes them
  from the hook, which applies `resolveSelectedDays` as `generateMetrics` does.

## Rendering

- `useStoresReady()` reports not ready on its first render, always: `obfuscatedStorage` is synchronous, so
  `hasHydrated()` is already true on the first client pass while the server rendered these sections with empty stores.
  Seeding the hook from `hasHydrated()` reproduces the hydration mismatch.
- `year` is not persisted but defaults to the clock's year at module load, which the prerender fixed at build time, so
  `SiteTitleYear` and the sidebar's `Years` show the server's year until the stores are ready.
- `Calendar`'s `today` starts as `null` and is set in an effect, so server and client agree; every predicate taking
  `today` handles `null`.
- A past day the plan holds stays clickable. The `isDisabled` expression uses `||`, not `??`, because `disabled`
  defaults to `false` and `??` would never reach the past-day branch.
- `disabled` carries no class of its own: a class entry under that key would paint every past day. No day is faded
  with `opacity`, because a faded numeral falls below 4.5:1.
- The month header formats the title as one date with `formatDateParts`, because two `formatDate` calls with a space
  assume English order and no joining word.
- `PlannerPanel` is remounted by `key={previewAlternativeIndex}` to replay its entrance, so any state inside it is
  lost on each Alternative change. The drawer header names `previewAlternativeIndex` because its figures are read
  from that index.
- A Quarter is a Quarter of the Planning Window, so `Q5` is right at the default one Carry-over Month. The monthly
  chart sizes its axis from the plan's own data, not the filters, which may have moved on while an older plan is on
  screen.
- The Summary counts only Holidays inside the Planning Window (`holidaysInPlanningWindow`), because the store holds two
  years. `generateMetrics` must not take the same narrowing.
- `Summary` measures against two denominators on purpose: the badges and Gain against the budget, Efficiency and
  Bonus Days against the days placed. They agree only when the whole budget is spent, which is why each figure names
  its baseline and the badge says "over budget" rather than claiming to count Bonus Days.
- The "alternatives that add more days" banner compares only Alternatives of the chosen Strategy, since the others
  carry their own `maxAlternative`. Without Premium its action is a button opening the Premium modal, because a link
  to the calendar opened nothing the label promised.
- A sign, unit or bracket around a counter is part of the message, placed with an `<n>` tag, so each language puts the
  `x`, `%` or `+` where it writes them. `MetricCard` has no `symbol` prop for that reason, and the badges carry ICU
  plurals because a one-day budget is reachable.
- The Country and Region badges read the location store, filled by `StoresInitializer`, because below `lg` the sidebar
  mounts its controls only while the drawer is open.

## Accessibility

- Each fact has one live region: the grid's `sr-only` status for calculating and updated, `ManagementBar`'s for no
  plan, and `PlannerPanel`'s `Status` for the Remaining Budget. `PtoDays.tsx` shows the same number and is
  deliberately not live, so a change is announced once.
- The mobile drawer is a `region`, not a `dialog`: always open, never dismissed. Passing `role="region"` works
  because Radix writes its `role="dialog"` before spreading props, and no `aria-label` goes with it because Radix's
  `aria-labelledby` comes first and wins.
- `Calendar` is not a grid: every day is a `<button>` in the tab order with its full date and state in its name, and
  the test fails on a bare grid role.
- The Legend's toggle stays `display: none`, out of the tab order, until the stuck container query promotes it, and
  the collapsed content is clipped rather than hidden, because only the query knows whether the card is stuck.

## Layout

- The Legend's stuck state is CSS alone (`scroll-state(stuck: bottom)`); a fallback for browsers without it belongs
  beside `Legend.tsx`. An inert, invisible copy of the open card shares the grid cell so the sticky container never
  changes height; a shrinking card would unstick and restick every frame. Its entrance keyframe is named through
  `--legend-item-keyframes`, which a rename of `legend-item-in` has to follow
  ([`../../../styles/AGENTS.md`](../../../styles/AGENTS.md)).
- `DRAWER_SNAP.EXPANDED` stays below 1: the drawer is `100dvh` with `max-h-none`, so at 1 it covers the screen with
  nothing to tap and vaul's `touch-action: none` kills scrolling. Keep `max-h-none` while the height is `100dvh`, or
  `Drawer.tsx`'s base cap clamps the box while vaul translates it as full height.
- `Roadmap.tsx`'s feature list carries `min-w-0`, or the German cards hold the column wider than the room beside the
  rail.
- `ManagementBar` listens for the `TUTORIAL_EVENT` window events `useTutorial.tsx` dispatches on mobile to expand and
  collapse the drawer. The coupling is loose on purpose, so the tour imports no planner state, and a search for the
  listener's caller finds nothing.
- `Contact.tsx` reads the `roadmap` namespace, imports global `contact.css`, and opens the modal on a `#contact` hash
  that no link in the repository points to.

## Couplings outside the folder

- `Hero.tsx` on the homepage draws its mock-up month with `MODIFIERS_CLASS_NAMES`, `EffectiveDaysBand.tsx` and
  `isEffectiveStretch`, so a change to a day's look or to the band changes the hero.
- The sidebar's `WorkdayCounter.tsx` imports the range helpers from `utils/helpers.ts`, and its calendar modal renders
  `Calendar` in range mode.
- The selection resolves against the Variant's Holidays, not the visible rows, so a selection a search hides still
  counts; select-all is the exception and acts on the visible rows.

## Testing

- `e2e/` only checks that `/planner` answers and that the quick start arrives there, so nothing outside these files
  pins planner behaviour.
- `rangeStart` and `rangeEnd` share a class string, so a substring assertion cannot tell them apart.
- `Summary.test.tsx` keeps `core/animate/icons/Icon` real, because mocking it drops `IconWrapper`, which every animated
  icon renders through.
- `YearTimelineChart` tests read `style.left`, not `style.width`: happy-dom drops the `max(8px, N%)` width it cannot
  parse.
