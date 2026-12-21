# apps/web/src/infrastructure

## Layer rules

- This layer reaches `src/ui/` only through the two readers of the locale bundles, `i18n/config.ts` and
  `markdown/buildMarkdownPage.ts`, via `@i18n/messages/<locale>.json`. The bundles are translation data; moving them to
  a fourth tier is the move [ADR 0012](../../../../docs/adr/0012-shared-date-helpers-stay-in-the-application-layer.md)
  weighed and rejected for the date helpers. The contract suite fails any other importer of `@ui/`, `@i18n/`,
  `@styles/` or `@assets/` here, so the driver.js client takes its close icon as an injected config field.
- "Worker" means two things: `workers/` is a browser Web Worker, and the Cloudflare Worker is the deployment target.
  Nothing in `workers/` runs on the server.

## Effect

- Work deferred with `after()` re-provides the layer, because the outer program has already run.
- Logging is the exception to Effect: `logger` is also a plain export, used where there is no layer to provide
  ([ADR 0002](../../../../docs/adr/0002-effect-for-external-service-boundaries.md)). `LoggerService` stays a tag
  ([ADR 0013](../../../../docs/adr/0013-loggerservice-stays-a-tag.md)) because, with an explicit return annotation, a
  `yield* LoggerService` creeping into `activateWithEmail` fails the build. It is not a substitution seam: the tag and
  the import hand back the same object.
- `traced` in `span.ts` resolves `ctx.tracing` first and then calls the work exactly once. A `try`/`catch` that falls
  back to `run()` reads the same and is a double-charge bug: a rejected payment would run a second time.
  `span.test.ts` pins the call count. `Effect.withSpan` is wired to nothing, because the runtime's span lives only
  inside a callback and no bridge can reach it
  ([ADR 0017](../../../../docs/adr/0017-observability-is-the-platform-export.md)).

## Logging

`logging/logger.ts` and `logging/contract.ts` are byte for byte contribKit's, apart from `LOG_SERVICE`; change them in
both repositories. Each call writes one JSON line to `console[level]`, and Cloudflare exports it
([ADR 0018](../../../../docs/adr/0018-the-platform-is-the-log-transport.md)).

- A log call cannot fail its caller, because `logger` is called bare from Zustand actions and both payment handlers,
  where a throw inside an `Effect.gen` is a defect no `catchAll` maps. `context` is spread first so a caller cannot
  relabel its line's level or service, and `serializable` writes a value `JSON.stringify` cannot hold as
  `"[unserializable]"`.
- workerd refuses I/O on behalf of another request, so a module-level buffer that one request's timer flushes cannot
  deliver another request's lines. Writing to `console` leaves nothing to outlive the request.
- `next.config.ts`'s `compiler.removeConsole` excludes the `LOG_LEVEL` values, so production strips every other
  `console` call; the contract suite holds the two lists equal.
- `stripQuery` drops the query from any `url` field in a log context, because Stripe appends
  `payment_intent_client_secret` to the return URL and the activation route logs per failure. Cloudflare's
  `redact_query_string` covers only the request URL the platform records, not a field a caller logs.

## Request context and environment

- `getCloudflareContext()` is valid only inside a request
  ([ADR 0004](../../../../docs/adr/0004-cloudflare-workers-as-deployment-target.md)). `getPublicEnv` uses the
  `{ async: true }` form, which works during prerender; `getRequestPublicEnv` is the synchronous per-request reader
  the contact transports use. Pointing those transports at `getPublicEnv` changes the context form on the path that
  decides where a contact email goes, which only a real build can verify.
- `getPublicEnv` carries no cache, because its values are deploy-time constants, and `'use cache'` stays out
  ([ADR 0015](../../../../docs/adr/0015-cache-components-stay-off-on-the-workers-runtime.md)).
- `next-intl/server` breaks a route handler on workerd: `getTranslations` memoises its message loading in a cache that
  outlives the request, so the second request throws `Cannot perform I/O on behalf of a different request`. Node has no
  such rule, so nothing reproduces it locally. `buildMarkdownPage.ts` uses `createTranslator` over the static bundles,
  and its test asserts it never imports `next-intl/server`.

## Locales

- `isLocale` sits beside `LOCALES` rather than being derived from `resolveLocale`, because the Web Worker needs it and
  `resolveLocale` pulls in `routing`.
- `NEXT_LOCALE` is not `httpOnly`: a browser discards a later `document.cookie` write to an `httpOnly` name, so a
  client-side language switch would never persist. Its `path: '/'` is load-bearing: next-intl's default leaves it
  unset, and a cookie set on `/es/planner` would be scoped to `/es` while the client's write scopes itself to `/`.

## Gotchas

- `getCountries` collates in the locale it localises its labels in, because the Worker's default locale is not the
  visitor's. `getRegions` passes none, because `date-holidays` labels are in whatever language it emits.
- The proxy re-sets an existing valid `user-country` cookie instead of detecting again: writing back the value it has
  slides the week-long expiry, keeping the detection subrequest off the hot path.
- The Open Graph block declares the logo's real 256x256 and so uses a `summary` card, since `summary_large_image`
  needs 300 pixels of width. The test reads the PNG's dimensions, so a real social card turns it red.
- `PREMIUM_SESSION_LIFETIME_SECONDS` in `services/premium/cookie.ts` is the one lifetime: the JWT expiry derives from
  it, so a cookie never outlives its token.
- The session error vocabulary lives in `services/premium/sessionErrors.ts`, apart from `session.ts`, so the
  check-session route can import the classification without importing `jose`.
