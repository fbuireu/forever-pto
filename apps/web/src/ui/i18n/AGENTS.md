# apps/web/src/ui/i18n

The catalogues only. `LOCALES` in `@infrastructure/i18n/locales` is the locale list: a bundle it does not name is
ignored, and a locale with no bundle breaks the dynamic import in `config.ts` at request time. That import
interpolates the locale into a path, so the bundler globs `messages/` and any `.json` dropped there becomes a bundle
candidate.

## Checks

The contract suite holds every bundle to `en.json`'s key set, fails ALL-CAPS copy outside a named acronym allow-list,
requires the cookie policy and the consent catalogue to name every cookie the code sets, fails copy that says the
holiday data comes from an API (the dataset ships with the app), and scans `de.json` and `fr.json` for formal address
against an allow-list. `../utils/currencies.test.ts` fails a message that carries a currency symbol; the amount
arrives formatted, as `{amount}`.

## Gotchas

- There is no fallback to English: `config.ts` sets no `onError` or `getMessageFallback`, so a missing key renders
  its path. Key parity is what keeps that out of production.
- Key parity compares key sets, not values or readers. A message copied into a second namespace diverges unseen
  (which is why the email messages every form shares live in `validation.email` alone), and an orphaned key ships
  without failing anything.
- Two readers are easy to miss before deleting a key: the FAQ entries are listed by hand in both `Faq.tsx` and
  `JsonLd.tsx`, and `planner.description` and the `metadata` namespace are read by `createTranslator` in
  `buildMarkdownPage.ts` for the Markdown twin. Renaming a `metadata` key also reaches `routeMetadata.ts`,
  `notFoundMetadata.ts` and `JsonLd.tsx`; a miss there degrades the structured data or the twin silently.
- A namespace is a feature, not a component: `pages/planner/Contact.tsx` reads `roadmap`, while `contact` is the
  contact form's.
- The snake_case keys are machine codes looked up by a value from elsewhere (`toasts.promoCodeErrors.*` mirrors
  Stripe's promotion-code errors; `contact.errors.*` and `checkout.errors.*` mirror the `ApiError` constants and the
  contact schema's Zod codes), so a rename breaks silently. A code with no key falls back to the namespace's generic
  copy, which hides the omission.
- `resolveApiErrorMessage` reads `<feature>.errors.<code>` before `errors.<code>`. `checkout.errors.internal_error`
  overrides the base to say the card was not charged, which is load-bearing
  ([`../AGENTS.md`](../AGENTS.md), *Checkout*).
- `core/` components may not call `useTranslations`, so their accessible names come from the caller, usually through
  `a11y`. A namespace named after a `core/` component is an orphan by construction.
- A rich-text tag can hold the counter: `<b><n>#</n> more days</b>` keeps `SlidingNumber` inside the plural message,
  with the translator positioning it. A label and its number are one message (`<label>Suggested:</label> <n>{count}</n>`)
  so French can space its colon. A tag never shares a name with an argument, because the tag's function replaces the
  value.
- `manualAdjustments` is one whole sentence per shape (`addedOnly`, `removedOnly`, `addedAndRemoved`), so each
  language orders its verbs freely.
- `homepage.stats.plansValue` reads `12.000+` in German because German CLDR has no compact form at that magnitude.
- `tutorial.steps.alternativesDescription` says the recommended Alternative is marked with a sparkle because
  `PlannerPanel.tsx` draws `Sparkles`; nothing catches a mismatch.
- Some key names hold a term [`GLOSSARY.md`](../../../../../GLOSSARY.md) retires (`alternativesManager.totalOff`,
  `ptoDays.autoAssigned`, `workdayCounter.dateRange`); renaming one edits every bundle and call site.
- Namespaces only the server reads are dropped from the client catalogue by `SERVER_ONLY_NAMESPACES` in
  `infrastructure/i18n/clientMessages.ts`. Forgetting one costs bytes, never a blank string, and its test fails client
  code that reads a namespace the client is not sent. Rendering more copy on the server is not an option, because the
  planner is client-side end to end ([ADR 0001](../../../../../docs/adr/0001-planner-runs-in-the-browser.md)).
- Transactional email copy is hard-coded English in `application/email/templates/Contact.tsx` and has no locale
  plumbing; log and error-report strings are never translated.
