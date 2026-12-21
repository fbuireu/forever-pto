# apps/web/src/app

## The proxy and the Markdown twin

- Security headers are not set in `src/middleware.ts`: they are `SECURITY_HEADERS` in `next.config.ts`, whose
  `source: '/(.*)'` covers every request, which the proxy's matcher does not.
- The proxy hands the Markdown route its path in the `x-markdown-path` request header, because inside a route handler
  `request.url` is the URL the visitor asked for, not the rewrite target. The route reads only the header, with no
  query fallback: a fallback would let `/planner?path=/legal/terms-of-service` serve the terms under the planner's URL.
- On a direct hit the proxy overwrites that header with a sentinel instead of deleting it, because `@opennextjs/aws`
  merges the middleware's request headers into the originals rather than replacing them, so a deleted header
  survives. Only `e2e/api/markdown.spec.ts` sees the runtime; the unit test sees only the intent.
- The twin looks a route up by exact match on the locale-stripped path, and an unlisted path answers 404, so it never
  claims a page exists whose HTML is the 404. `Vary: Accept` is on both its branches.
- The HTML pages do not carry `Vary: Accept`. The app is safe because the proxy runs before any cache lookup, but an
  intermediary cache could serve the HTML to a client asking for Markdown. Adding it to `SECURITY_HEADERS` would
  fragment the CDN cache on every asset, so it is a hit-rate decision, not a refactor.
- The rewrite has no guard of its own: `config.matcher` keeps `/api` and every dotted path out of the proxy. Widening
  the matcher means adding a guard.
- The matcher excludes only a literal dot, so `//host/payment/confirmation` reaches the confirmation redirect, where
  `new URL(homePath, request.url)` would read the path as protocol-relative. The proxy sets the target on
  `new URL(request.url).pathname` instead.
- The `NEXT_LOCALE` cookie is written through `LOCALE_COOKIE_POLICY`, the object `routing.ts` also hands next-intl,
  because the client-side language switcher writes the same cookie from `document.cookie`. That is also why it is not
  `httpOnly`.

## Routes

- `[locale]/layout.tsx` exports `dynamicParams = false`, so a first segment that is not a locale answers 404 at the
  router on every prerendered route.
- `(app)` has no group-level layout, so `payment/confirmation` renders without the planner chrome after a Stripe
  return. No page in `(app)` calls `notFound()`, so the group has no `not-found.tsx`; a page that starts calling it
  needs one, or Next draws its built-in 404 inside the root layout.
- `planner/layout.tsx` mounts the one `SidebarProvider`; `AppSidebar` mounts none.
- The Stripe webhook reads the raw body with `request.text()`, because parsing it as JSON breaks signature
  verification.
- The `.well-known` folder's leading dot hides it from TypeScript's `**` glob, so `tsconfig.json` names
  `src/app/.well-known/**/*.ts` in `include`; without it neither `pnpm typecheck` nor `next build` types the handler.
  Its 404 carries `no-store`, because a 404 with no `Cache-Control` is heuristically cacheable.
- `global-error.tsx` bundles only `en.json` and hard-codes `lang="en"`, on purpose: every catalogue would cost every
  route about 500 KB, and a lazy load cannot help on the page that renders when a chunk failed to load.
- Every document-rendering file puts `DOCUMENT_BODY_CLASS` on `<body>`, or it renders in the fallback fonts.
- `[locale]/layout.tsx` and `global-not-found.tsx` export `viewportFit: "cover"`, so every element pinned to an edge
  takes its own safe-area inset. `global-error.tsx` is a client component, which cannot export `viewport`.
- Every route shell carries `MAIN_CONTENT_ID`, or the skip link is dead on that route; `SkipToContent.test.tsx` fails
  when the set of declaring files changes.
- The planner's `next/dynamic` sections are still in its first load, because a `dynamic()` rendered on the server is
  fetched at hydration. What keeps the load small is what those sections import lazily.

## Unknown URLs

Every unknown URL a locale claims is answered by `[locale]/(marketing)/[...rest]/page.tsx`, which only calls
`notFound()`: a segment's `not-found.tsx` renders only for a `notFound()` thrown inside that segment, and
`global-not-found.tsx` runs with no layout and no request, so it cannot know a locale. The catch-all is `[...rest]`,
not `[[...rest]]`, which would collide with the group's own page.

- A `notFound()` thrown by a page is drawn by the browser: the server answers 404 with Next's error document and the
  flight data, and `lang`, the title and the shell arrive with the script
  ([ADR 0024](../../../../docs/adr/0024-unknown-urls-answer-from-a-catch-all-under-the-locale.md)).
- The title comes from the catch-all's `generateMetadata`, since a `not-found.tsx` cannot export metadata.
- `global-not-found.tsx` reads nothing off the request and renders in the default locale.
- The contract suite holds the rules: one catch-all under `[locale]` with nothing in it but `notFound()`,
  `dynamicParams = false` on the root layout and no other `generateStaticParams` under `app`, and no `headers()`,
  `cookies()` or `x-next-intl-locale` in `global-not-found.tsx`.

## Premium session

- `GET /api/check-session` separates did not verify from could not verify. An expired, malformed or foreign token
  clears the cookie silently. An absent `JWT_SECRET` keeps the cookie and logs at error, so the session works again
  the moment the variable returns; in one branch, a dropped variable would log every holder out without a line.
- A rotated secret lands in the silent branch, because every live token then fails the MAC exactly as a forged one
  does, and the `GET` has no rate limiter to bound error logs. Do not promote a signature failure to
  `SessionConfigurationError`.
- `GET /api/payment/activate` is Stripe's `return_url` for payment methods that redirect (iDEAL, Bancontact, 3DS),
  where `confirmPayment` resolves with no intent and the browser has already left. It is a GET that grants an
  entitlement, so it compares the client secret in constant time and length-first (the loop runs over the expected
  length, so a string that starts with the secret would otherwise pass), short-circuits on `redirect_status`, is
  rate-limited and answers `no-store`.
- The session cookie is `sameSite: 'strict'`, and the payer arrives through a chain that started cross-site, so the
  confirmation page reads success from the `activation` query parameter, never from the cookie's presence.
- The activation proof cookie is readable by script, because an HTTP-only proof could be spent only by a request,
  and a reload between the server spending it and the page reading the answer would lose the report.
- The confirmation page mounts `PremiumSessionSync`, because the premium store checks the session only after a
  rehydration with no recent verification, which is false for any donor who opened the planner before paying. Without
  it a redirect donor is charged, holds a valid cookie and finds every feature locked.
- The confirmation page reads its query through `paymentConfirmationQuerySchema.validate`, because Next hands a
  repeated parameter over as an array, which the proxy's `has()` passes: a repeated `payment_intent` would reach
  Stripe as an array, and a repeated `activation` would claim Premium is active.

## SEO

- `robots.ts` disallows nothing, because a crawler obeys a `Disallow` by never fetching the page and so never reads
  its `noindex`. `/_next/static/` stays open so a crawler can render the pages.
- `isIndexable` fails closed: a path with no `SITE_ROUTES` row is private, so forgetting the table leaves a page out of
  the sitemap rather than advertising a private one.
- `SITE_ROUTES` is `as const satisfies`, because the literal `titleKey` types let `t()` reject a mistyped key at
  compile time; widened to `string`, it compiles and renders a blank heading.
- The FAQ's structured data sits on the homepage because that is the page that renders the FAQ, and search engines
  expect marked-up questions to be visible.
- `getCloudflareContext()` in its bare form fails where there is no request, so anything evaluable at build
  (`sitemap.ts`, `robots.ts`, the `.well-known` handler, `getPublicEnv.ts`) uses `{ async: true }`. Copying a sync
  call into a prerendered path is the failure to watch for.

## Testing

Handler tests import the route with `await import('./route')` after the mocks: a hoisted `vi.mock` factory runs
before the file's own `const`s exist, so a factory that closes over one throws.
