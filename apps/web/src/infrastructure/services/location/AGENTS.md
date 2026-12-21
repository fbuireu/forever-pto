# apps/web/src/infrastructure/services/location

The guessed Country is a convenience, not a fact: the user can override it and nothing downstream may treat it as
authoritative. Everything here runs inside the middleware on the Worker, the fetches included, though they read like
browser calls.

## Gotchas

- A present `cf-ipcountry` header is final, even when it says `XX` or `T1`: the two network strategies would locate
  the Worker's own egress rather than the visitor, and with no cookie set on failure every navigation would repeat up
  to three subrequests for a wrong answer. They run only when the header is absent, which is local development.
- `detectCountryFromCDN` fetches `/cdn-cgi/trace` from `NEXT_PUBLIC_SITE_URL`, this app's own origin: unset, the
  fetch fails and the chain continues; pointed at another environment, it reports that environment's answer
  ([ADR 0004](../../../../../../docs/adr/0004-cloudflare-workers-as-deployment-target.md)).
- `detectCountryFromEgressIP` measures the runtime's egress (on Cloudflare, the colo), never the visitor, which is why
  it is last.
- The empty string is the failure value throughout, never `null` or a throw, so the middleware is never taken down by
  detection.
- `normalizeCountryCode` is every strategy's exit because the answer reaches the week-long `user-country` cookie and
  `new Holidays(country)`. `DetectedCountryCode` is that rule as a brand, so `setLocationCookie` cannot receive an
  unchecked value; the browser's own reader stays a `string` because `ui` reaches `@infrastructure/*` only through
  the listed seams.
- Effect programs here are run with `Effect.runPromise` inside each strategy because the middleware has no
  `ApplicationLayer`, and they log through the `logger` import, the logging exception in
  [ADR 0002](../../../../../../docs/adr/0002-effect-for-external-service-boundaries.md).
- The `api.ipify.org` and `ipinfo.io` bodies are read as `unknown` through `stringField`, not cast: a `null` body
  would throw inside the generator, a defect `Effect.orElse` does not recover, and the middleware would reject. Not
  zod either, because the middleware runs on every navigation and its import graph does not reach zod: one
  `z.object` with `validate` bundles to about 25 KB compressed, and `zod/mini` has no `validate`.
- Only the CDN failure is logged, with the rejecting call's message as `reason`, because an `Error` in a log context
  serialises to nothing. The egress chain fails silently, so an absence of logs does not prove detection works.
- `utils/strategies.test.ts` uses locale constants as country codes by coincidence of spelling; the Country is never
  inferred from the language.
