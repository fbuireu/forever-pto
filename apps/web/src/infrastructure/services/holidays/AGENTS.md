# apps/web/src/infrastructure/services/holidays

This is the whole Holiday data path, and it runs in the browser: the holidays store reaches it through a dynamic
`import()` ([ADR 0001](../../../../../../docs/adr/0001-planner-runs-in-the-browser.md)). Nothing it imports may use a
Node or Cloudflare API, and it logs through the `logger` import rather than `LoggerService` because the browser path
has no Effect layer ([ADR 0002](../../../../../../docs/adr/0002-effect-for-external-service-boundaries.md)). The work
is synchronous on the main thread, not in the Web Worker.

## Rules

- `forYears` fetches `year` and `year + 1` as a literal, a third statement of `MAX_CARRY_OVER_MONTHS` beside the
  slider clamp and the DTO's keep window
  ([`../../../domain/calendar/AGENTS.md`](../../../domain/calendar/AGENTS.md)): raising the bound past 12 means
  widening it here too.
- Only `public` and `bank` entries survive, because `school`, `optional` and `observance` still cost the user a PTO
  Day: admitting them turns Workdays into Free Days, inflates Effective Days and anchors Bridges. Someone who does not
  work those days adds them as Custom Holidays. `keepNonWorking` is the only filter on `type`; past this folder the
  string is only displayed and searched, so a second filter downstream would be invisible. Widening the set changes
  every plan.
- `location` is the only signal of Variant: `stampRegion` sets it on regional entries and nothing else, and the DTO's
  dedupe reads it ([`../../../application/dto/AGENTS.md`](../../../application/dto/AGENTS.md)). Dropping it, or
  setting it on national entries, silently rewrites the calendar.
- `new Holidays(country, region)` returns the region's complete calendar minus the national days the region does not
  observe, so concatenating the national lookup would restore them (Columbus Day in California). The national list is
  filtered to dates the regional lookup also emitted, rather than dropped, because it is the only source of entries
  without `location`. The `hasRegion` flag matters because with no Region the regional lookup is empty and an
  unconditional filter would empty the calendar.
- The filter and the DTO's dedupe both compare the raw `date` string, which works because both lookups emit the same
  `YYYY-MM-DD HH:mm:ss` for a shared day (checked across a year of US/CA). An upstream that formatted them
  differently would defeat both, silently.
- The Region list is derived here from the same source rather than read from the location store, or the label would
  stay the raw code (`CA`, not California) whenever this ran first.
- Failure is an empty calendar, never a throw: an unknown Country, a rejected Region code and a throwing DTO all log
  and return `[]`. The store keeps existing Custom Holidays when it fires.

## Testing

- `getHolidays.test.ts` replaces the `source/dateHolidays` module and runs the real DTO over a fixture whose regional
  entries carry no `location` and one national entry is an `observance`, so the stamp and the filter are proved
  rather than performed by the fixture.
- `dateHolidays.test.ts` asserts how the package is asked, never what it returns, since the bundled version is the
  shipped one.
