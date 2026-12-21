# apps/web/src/application/stores

## Persistence

- The storage XORs the blob against `NEXT_PUBLIC_STORAGE_KEY`, which ships in the bundle: obfuscation, not encryption
  ([ADR 0007](../../../../../docs/adr/0007-persisted-client-state-is-obfuscated-not-encrypted.md)). Every persisted field
  is therefore user-editable, so a rehydrated sealed union (`strategy`, `preferredMonths`, a Holiday's `variant`) is
  narrowed with the same predicate the worker uses, and a value outside it falls back or is dropped.
- A stored value that will not parse is discarded by the storage itself, which answers `null`. Left to zustand, the
  throw would leave the store unhydrated and the planner on its skeletons until a reload. The production case is a blob
  written under a previous `NEXT_PUBLIC_STORAGE_KEY`.
- A write whose value has not changed is skipped, because `persist` saves the whole slice on every `set`. The XOR and
  base64 output is byte for byte what the older per-character version wrote, so stored blobs still read;
  `utils/crypto.test.ts` pins both directions.
- `partialize` is the persistence contract, and some omissions are load-bearing: `year` (a returning visitor in
  January would plan the year they left; `migrate` strips it), `isCalculating` (a persisted `true` freezes the
  calendar for good), `previewAlternativeIndex`, `holidaysKey` and `planAskedFor`. The `location` store persists
  nothing.
- A migration adds no key a blob lacked, because the shallow merge would let an added `undefined` overwrite the
  initial state.
- `Date` survives the write and not the read, so a `Date` added anywhere in persisted holidays state needs its revive
  in `onRehydrateStorage`; a missed one surfaces as a string at render.
- The numeric filters are clamped in the store and again on rehydration, because the accrual calculator writes a
  computed budget and an old blob carries whatever a previous version allowed; `migrate` runs only on a version
  change.
- `maxAlternatives` can shrink between sessions, so a persisted selection index past the Alternatives resets to the
  Suggestion. Index 0 is the Suggestion and index n is `alternatives[n - 1]`; an off-by-one applies the wrong plan
  rather than throwing.

## Planning

- Only `triggerCalculation` raises `isCalculating`, and only a worker reply or the hook's cleanup clears it. A caller
  that raises it without changing a planning input freezes the planner with no spinner and no error, which is why no
  budget writer raises it.
- `planAskedFor` is how the worker's answer knows a person asked for it, so `planner_generated` reports only those
  runs. A handler asks only when its write changes something, because an ask no run follows waits for the next plan,
  which may be a restore. It lives here because `StoresInitializer` calls `setCountry` from an effect, so a filters
  write is not always a person.
- Applying an Alternative keeps the Manual Days and bumps `planRevision`, which `CalendarList`'s calculation effect
  depends on. The stored plan was sized against an older Remaining Budget and its Bridges were expanded through the
  Manual Days as pseudo-Holidays, so only a re-plan fixes both. `resetManualSelection` bumps it for the mirror reason:
  the freed budget is otherwise never spent. Removing either bump silently restores the bug.
- `toggleDaySelection` recomputes the Metrics and does not re-plan. It refuses to add a Manual Day on a weekend or a
  Holiday, and only on the add path, so a day a later Holiday lands on can still be taken back. Its engine imports are
  static because it is synchronous.
- `PLAN_IN_FLIGHT` is a `DayRefusal` the store never raises: `CalendarList` answers it while a run is outstanding,
  because the race is a UI-input problem and the store cannot see a request in flight.
- A date is held by a Holiday or by a Manual Day, and `addHoliday` and `editHoliday` refuse both. A Custom Holiday
  wins the date it lands on through every fetch, and editing a National or Regional Holiday makes it Custom, on
  purpose.
- `holidaysKey` names the filters the Holidays were fetched for, and a fetch a newer one overtook is dropped. `planKey`
  names the filters the plan was made for, read when the request is posted, not when the answer lands.
- Manual Days reach the pipeline as `manual-N` pseudo-Holidays, and Removed Days as `removedDays`, never as Holidays.
  The pipeline decides "nothing to plan"; this store maps its answer to `null`, its existing no-plan state.
- `fetchHolidays` and `fetchRegions` do no network I/O: they read the bundled `date-holidays` dataset, about 280 KB
  compressed, through `import()`. A static import would put it in the planner's first load; `location.test.ts` reads
  the store's source to keep it out.
- `holidays.ts` reads the filters store through `getState()` inside actions, which is not reactive, and does not read
  the location store for Region labels, because chunk arrival would decide which effect ran first.
- The Troubleshooting reset clears the holidays and filters stores and deliberately not the Premium one: Premium is
  never revoked from a donor ([ADR 0008](../../../../../docs/adr/0008-premium-derived-from-payment.md)), so the store
  has no reset action.

## Premium

- `checkExistingSession` hands one in-flight request to every concurrent caller, because `PremiumFeature` runs it from
  every gate on the screen, one per Holiday row.
- It clears Premium only when the server answers that there is no session. A failed request or a malformed body
  throws, and its `catch` writes only `lastVerified` and `needsSessionCheck`; adding `premiumKey: null` there is the
  bug.
- `premium_activated` fires on the move from no key to a key, and a session restored from the cookie emits nothing.
  `confirmActivation`, called only by the confirmation page, is the one check that reports: the store cannot tell a
  first arrival from a cleared-storage return, so the one-shot activation proof decides.

## Logging

No file here imports the logger statically: `clientLog.ts` reaches it through `import()`
([ADR 0018](../../../../../docs/adr/0018-the-platform-is-the-log-transport.md)). Nothing awaits that import, because
several actions are synchronous, so a log lands a microtask after the action returns. A test asserts with
`await vi.waitFor(...)`, after an `expect(spy).not.toHaveBeenCalled()` that fails if the import turns static.
`hydration.test.ts` is the one suite that keeps the real storage.
