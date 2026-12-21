# apps/web/src/infrastructure/clients

## Effect services

- Every Live layer is `Layer.sync` and reads its environment inside the call, never at construction:
  `ApplicationLayer` builds every client on every entry point, so each reports a missing variable as its own tagged
  error. A read at construction would be a defect no `catchAll` sees, and a missing `RESEND_API_KEY` would break the
  payment route.
  Tests provide mock layers and never reach the network
  ([ADR 0002](../../../../../docs/adr/0002-effect-for-external-service-boundaries.md)).
- Turso opens a connection per call, so nothing spans two calls: writes that must succeed together have no guarantee
  today. A Worker has no process exit to close the server-side stream the first statement opens, so `withConnection`
  closes it in a `finally`.
- `execute` answers `changes`. There is no `rowsAffected` on its result, and reading one is silent: it is the field on
  the raw Hrana result and on a `batch` `ResultSet`, which is why it looks plausible.
- The Stripe server client uses `createFetchHttpClient()`, because the Workers runtime has no Node HTTP stack
  ([ADR 0004](../../../../../docs/adr/0004-cloudflare-workers-as-deployment-target.md)).
- The pinned Stripe API version decides object shapes, and the SDK's types move with it, so code that reads a response
  through a cast keeps describing the previous version (a `PromotionCode` carries its coupon under `promotion` on the
  pinned one). On an SDK bump, grep the payment paths for `as unknown as` and `expand`, where the types stop checking.

## Browser clients

- `payments/stripe/client.ts` imports `@stripe/stripe-js/pure`, because the bare entry injects the script tag the
  moment it is imported; the contract suite fails a value import of the bare entry and a module-scope ask for the
  promise. `StripePreload` asks on every page so Stripe's fraud signals see the visit
  ([ADR 0022](../../../../../docs/adr/0022-stripe-js-loads-on-every-page-for-its-fraud-signals.md)).
- A failed Stripe.js load (a content blocker, a proxy blocking `js.stripe.com`) is cleared from the memo so the next ask
  loads again. It is an expected condition the checkout shows, and nothing logs it.
- `trackingEnvironment` decides the environment from the hostname, because `NODE_ENV` is `production` on a preview
  Worker too.
- driver.js's public `destroy()` does not call `onDestroyStarted` (it is `h(false)`, and the hook runs only for a
  truthy argument), so `DriverClient.destroy()` unmounts the close buttons' React roots itself before delegating.

## Testing

SQL that has to hold under concurrency runs against `db/turso/fixture.ts`, an in-memory `node:sqlite` database that
answers each statement on a later task, so two programs interleave as two requests do. The contact fixture creates the
columns the repository writes; the production table lives only in Turso, so nothing holds the two shapes equal.
