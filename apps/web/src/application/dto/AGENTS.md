# apps/web/src/application/dto

- `holiday/types.ts` is imported by the pure calendar domain, a layering inversion kept on purpose
  ([ADR 0003](../../../../../docs/adr/0003-pure-calendar-domain-effectful-payment-domain.md)). It is safe only while
  everything in it evaluates inside a Web Worker with no DOM: types, one const object and `isHolidayVariant`. Add
  nothing with a runtime dependency there.
- `isHolidayVariant` exists because persisted state is obfuscated, not encrypted
  ([ADR 0007](../../../../../docs/adr/0007-persisted-client-state-is-obfuscated-not-encrypted.md)): a stored `variant` is
  a string a user or an older build may have written, and a value outside the union would drop out of the counts
  while still blocking its date. The holidays store's rehydration drops such an entry.
- The payment mappers disagree about the unit of `amount`, on purpose: `paymentConfirmationDTO` divides by 100 for a
  screen, and `paymentDataDTO` keeps Stripe's minor units for the payments table.
- `holidayDTO.create`'s first sort compares only the `location` flag, so the dedupe keeps the National Holiday when a
  Regional one falls on the same date. It is not the chronological sort, which comes last.
- There is a keep window and a display window. `create` keeps the widest window the Holiday source can fill
  (`MAX_CARRY_OVER_MONTHS`), and sets `isInPlanningWindow` from the actual Planning Window. That flag is a snapshot,
  so the holidays store recomputes it for the Custom Holidays it carries across a fetch. Only the display reads it,
  through `holidaysInPlanningWindow`, and the contract suite fails a read anywhere else.
- Schemas carry message keys, not messages, for server-side validation; the UI builds its own with translated
  strings. A new validation rule is also a new member of the messages interface, or the localised form silently
  loses the message.
- The Donation form holds the amount as `number | null`, because `NumberInput` owns the text and reports `null` for
  an empty or unreadable field; an empty submit still fails on the minimum's own message
  ([ADR 0021](../../../../../docs/adr/0021-numbers-a-visitor-types-are-localised-text-fields.md)).
- The body and query schemas are checked with `.validate()`, which answers a boolean, transforms nothing and lets
  extra keys through. A schema here must not grow `.transform`, `.default` or `.catch` and expect `validate` to apply
  it, and a caller copies the fields it needs rather than passing the body on. `paymentIntentIdSchema` is read with
  `zodParse` instead, because only a parse hands over the branded type.
- `premium/schema.ts` is loaded through `import()` by `checkSession.ts`, which is in the first-load chunk of every
  page: a static import would add zod, roughly 25 KB compressed, to every visit. Keep it dynamic, and keep anything
  heavier than zod out of the file.
- `contactSenderKey` strips a `+alias` from the local part, so a sender cannot bypass the contact guard by typing a
  new alias. It does not widen `normalizeEmail`, which Premium recovery is keyed on: stripping aliases there would
  change who can recover an entitlement.
- The amount and length bounds are exported so the copy interpolates them through ICU; the structured data's
  `minPrice` reads `AMOUNT_MIN` too.
