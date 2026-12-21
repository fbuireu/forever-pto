# apps/web/src/domain

- Nothing here imports `effect`, `@infrastructure/*` or a vendor SDK, tests and type-only imports included; the
  contract suite holds both contexts to it ([ADR 0023](../../../../docs/adr/0023-the-payment-domain-is-types.md)). A
  program that asks for a service tag is a use case, and a function that reads a vendor's shape is that vendor's
  adapter. Do not extract repository interfaces into the domain: the service tags already are the interfaces.
- `calendar/` reaches outside itself for `HolidayDTO` and `HolidayVariant` in `@application/dto/holiday/types`, the
  date helpers in `@application/shared/utils/dates`, `temporal-polyfill` in `utils/helpers.ts` alone and the `Locale`
  type from `next-intl`, and for nothing else. The dates arrow points the wrong way on purpose
  ([ADR 0012](../../../../docs/adr/0012-shared-date-helpers-stay-in-the-application-layer.md)), and `HolidayDTO` is
  safe there only while its file holds types, one const object and its predicate.
- A new outside import in `calendar/` has to resolve inside a Web Worker with no DOM and no server context
  ([ADR 0001](../../../../docs/adr/0001-planner-runs-in-the-browser.md)). The suite sees imports, not what a module
  touches when it runs: one that reads `window`, `process` or a Node built-in still builds, the worker throws,
  `useCalculationsWorker` discards it without reporting anything, and the visitor sees an empty plan and no error.
  Every test runs on the main thread, so none catches it.
