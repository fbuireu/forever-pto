# apps/web/src/application

## Couplings

- `stores/premium.ts` imports `@ui/adapters/session/checkSession`, the one import from this layer into `ui`, so a move
  of that file moves this import too.
- Configuration arrives as plain values, never read from the environment here
  ([ADR 0004](../../../../docs/adr/0004-cloudflare-workers-as-deployment-target.md)). Stripe, Turso and Resend arrive
  as Effect service tags the caller provides ([ADR 0002](../../../../docs/adr/0002-effect-for-external-service-boundaries.md)).
  A Zustand action has no Effect context, so the stores log through `shared/utils/clientLog.ts`, which imports the
  logger dynamically.
- `zodParse.ts` is server-only despite living under `shared/`: it requires `LoggerService`. Browser-side validation
  goes through the schema factories in `dto/`, which take translated messages.

## Dates

`shared/utils/dates.ts` is the app's date library, over `Temporal.PlainDate`
([ADR 0005](../../../../docs/adr/0005-temporal-polyfill.md)); there is no `date-fns`.

- Every calendar day this layer produces is a `Date` at local midnight, so `toISOString()` shifts it across a time
  zone. Payment timestamps are instants, and nothing compares them as days.
- `dayIndex` and its siblings are integer arithmetic because the planning engine calls them once per candidate per
  pick, where a `Temporal.PlainDate` round trip is the cost that matters. `dates.test.ts` pins them across both
  daylight-saving changes with the zone set to Europe/Madrid, since a UTC runner could not tell a wrong implementation
  from a right one.
- `fromUpstreamCalendarDay` and `fromStoredInstant` in `dateIntake.ts` are not interchangeable. `date-holidays` emits
  some entries with an offset (`'2027-03-09 00:00:00 -0600'`), which `new Date()` reads as an instant that is still
  8 March west of UTC−07:00, so an upstream value keeps its leading `YYYY-MM-DD` and drops the rest.
- Temporal's `dayOfWeek` is ISO (1 Monday to 7 Sunday) and `weekStartsOn` is JavaScript's (0 Sunday to 6 Saturday).
  `startOfWeek` bridges them with `weekStartsOn || 7`, because 0 is falsy. `getWeekdayNames` anchors on
  `new Date(2023, 0, 2)` because that date is a Monday; another anchor rotates every weekday header.

## Calendar export

- Every content line built from data goes through `contentLine` in `export/utils/sanitizer.ts`, which escapes and then
  folds past 75 octets, not characters: a Custom Holiday name is user-typed and `é` takes two.
- A `UID` must be unique across every calendar it lands in. `holiday.id` is the same for the same day in every
  Country, so UIDs are scoped by Country and Region, and `toUidToken` strips the space and offset the upstream date
  carries, since a space is what folding breaks on first.

## Email

- The contact template's `mailto:` encodes the address and the subject: the subject is what the sender typed, and an
  unencoded `&bcc=` would add a recipient to the operator's reply. Pin that on the `href`: the document prints the
  subject twice as escaped text, so a document-wide assertion passes whatever the template does.
- React Email's `Hr` writes its own grey `border-top` after the `border-color` a class gives it, so the rule names the
  top edge too (`border-t-email-line`).

## Deferred writes

- A deferred write that fails is logged and swallowed, because the response has already gone out. A failed payments
  save warns, since the Stripe webhook writes the row again; a failed contact write logs `error`, because nothing
  writes it again.
