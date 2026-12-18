# apps/web/src/app

## Purpose

The Next.js App Router tree: every URL the app answers, plus the file-convention entry points Next.js
discovers by name ([`sitemap.ts`](./sitemap.ts), [`robots.ts`](./robots.ts), [`global-error.tsx`](./global-error.tsx), [`global-not-found.tsx`](./global-not-found.tsx), `favicon.ico`).

This folder is a thin shell. Pages compose components from `@ui/*`; route handlers parse the request, run
an operation from `@infrastructure/api/operations` or an Effect program of their own against
`ApplicationLayer`, and put the outcome on a response.

## The tree

| Path | Role |
| --- | --- |
| `[locale]/layout.tsx` | **The root layout.** There is no layout file at the `src/app` root; this is the only file that renders `<html>`/`<body>` on the normal path, the only `generateStaticParams` for the locales, and it exports `dynamicParams = false` |
| `[locale]/(app)/planner/` | The planner screen: sidebar chrome in `layout.tsx`, content in `page.tsx` |
| `[locale]/(app)/payment/confirmation/` | Post-Stripe landing page; reads `payment_intent` from the query string |
| `[locale]/(marketing)/` | Homepage (`page.tsx`), its header/footer shell (`layout.tsx`), and the 404 of every locale: `[...rest]/page.tsx` and `not-found.tsx` |
| `[locale]/(marketing)/legal/` | Privacy policy, cookie policy, terms of service, legal notice |
| `api/` | The route handlers; see below |
| `.well-known/[...slug]/` | Catch-all serving the static JSON documents |
| [`fonts.ts`](./fonts.ts) | The `next/font/google` families, and `DOCUMENT_BODY_CLASS`, the `<body>` class that registers their CSS variables |
| `sitemap.ts`, `robots.ts` | SEO file conventions |
| `global-error.tsx`, `global-not-found.tsx` | Last-resort boundaries that render their own document |

## How a request reaches a page

[`src/middleware.ts`](../middleware.ts) runs first, and its `config.matcher` decides what it sees: everything except `/api`,
`/_next`, `/_vercel` and any path containing a dot, plus `/api/markdown` explicitly. In order it:

1. Lets a direct `/api/markdown` request through, and **overwrites the path header** on the way; see below.
   The branch is not decoration: without it a direct hit carrying `Accept: text/markdown` would match the
   next rule and rewrite the route onto itself.
2. Rewrites any request carrying `Accept: text/markdown` to `/api/markdown`, passing the pathname in an
   `x-markdown-path` **request header**, so every HTML URL has a Markdown twin without a second route
   existing. **The Markdown twin reads `SITE_ROUTES`, the same table the sitemap, `robots.txt` and every
   `generateMetadata` read**, so adding a route is one row.

   **The lookup is an exact match on the locale-stripped path, and that is load-bearing.**
   `routePathFromPathname` drops the locale segment and `findRoute` compares with `===`; a substring or prefix
   match would serve `/legal/privacy-policy-2024` as the privacy policy. `buildMarkdownPage` answers `null`
   for an unlisted path and [`api/markdown/route.ts`](./api/markdown/route.ts) turns that into a **404**, so the twin never tells a
   crawler or an agent that a page exists when its HTML is the app's 404. The `Vary: Accept` header is on
   the 404 too, so a shared cache cannot serve one representation for the other.
3. Redirects `**/payment/confirmation` to the locale home when `payment_intent` is absent.
4. Runs the `next-intl` middleware, which negotiates the locale and fills the `[locale]` segment.
5. Re-writes the `NEXT_LOCALE` cookie next-intl just set, through `setLocaleCookie`
   ([`src/infrastructure/i18n/cookie.ts`](../infrastructure/i18n/cookie.ts)), which applies `LOCALE_COOKIE_POLICY`: `secure`,
   `sameSite: 'lax'`, `path: '/'`. **It is the same object `routing.ts` gives next-intl**, which is the
   point: the client-side language switcher writes this cookie too, from `document.cookie`, and both
   writers have to agree, which is also why it carries no `httpOnly`: that would break every soft locale
   switch. See [`src/infrastructure/AGENTS.md`](../infrastructure/AGENTS.md). [`middleware.test.ts`](../middleware.test.ts) guards the step under
   `describe('locale cookie policy')`; the policy itself is asserted in
   [`src/infrastructure/i18n/cookie.test.ts`](../infrastructure/i18n/cookie.test.ts).
6. Hands the response to the location proxy ([`src/infrastructure/proxy/location.ts`](../infrastructure/proxy/location.ts)), which sets the
   detected-country cookie.

Security headers are **not** set here. They are the `SECURITY_HEADERS` array in [`next.config.ts`](../../next.config.ts), applied
through `async headers()` on `source: '/(.*)'`, which, unlike this matcher, really does cover every request.

**The pathname travels in a header because a rewrite does not change what the handler reads from the URL.**
Inside a route handler `request.url` is the URL the *visitor* asked for, not the rewrite target, so a query
the proxy appended would never arrive. The proxy `set`s the header, which overwrites anything inbound, and
the direct-hit branch `set`s it to `NEUTRALISED_MARKDOWN_PATH`. The route reads *only* the header and 404s
unless `isProxiedMarkdownPath` accepts it, with no fallback to the query: the fallback is the
vulnerability, not a convenience, since `/planner?path=/legal/terms-of-service` would serve the terms of
service under the planner's URL, cacheable for an hour. `middleware.test.ts` asserts both overwrites;
`route.test.ts` asserts the header wins over a disagreeing query and that neither an absent nor a
neutralised header reaches the builder.

**The direct-hit branch overwrites because deleting does not survive the adapter, and that is not a style
choice.** Next serialises `NextResponse.next({ request: { headers } })` as `x-middleware-override-headers`
plus one `x-middleware-request-<key>` per header, and Next's own router applies it by *deleting* every
original header absent from that list. `@opennextjs/aws` does not: `dist/core/routing/middleware.js` ends on
`headers: { ...internalEvent.headers, ...reqHeaders }`, a merge, so a deleted header is simply not
overridden and the caller's value survives, on the edge and Node.js middleware paths alike. Overwriting is
expressible in the mechanism that does exist, which is why the sentinel lives in `twin.ts` beside the header
name rather than being an empty string spelled twice. Only [`markdown.spec.ts`](../../e2e/api/markdown.spec.ts) can catch a regression here:
`middleware.test.ts` calls the exported function and reads what was handed to `NextResponse.next`, so it
sees the intent and never the runtime.

**[`markdown.spec.ts`](../../e2e/api/markdown.spec.ts) drives the twin the way a client does, and it is the only place the proxy,
the route and the header are proven to line up.** It requests the **page** route with
`Accept: text/markdown` and asserts what the twin produces on each branch, plus the claims no unit test
can reach: a bare `GET /api/markdown` 404s, so the overwrite is live end to end, and
`/planner?path=/legal/terms-of-service` serves the planner. It imports `MARKDOWN_ACCEPT`,
`MARKDOWN_PATH_HEADER` and `MARKDOWN_ROUTE` from [`src/infrastructure/markdown/twin.ts`](../infrastructure/markdown/twin.ts) rather than repeating
the strings, and asserts the cache headers directionally (a hit is `public` with a positive `max-age` and no
`no-store`, a miss has `no-store`).

**One module states the cache policy, and it is the one that knows the outcome.**
[`src/infrastructure/markdown/twin.ts`](../infrastructure/markdown/twin.ts) owns `MARKDOWN_ROUTE`, `MARKDOWN_ACCEPT`, `MARKDOWN_PATH_HEADER` and
`markdownTwinHeaders(found)`: content type, `Cache-Control` and `Vary` together. A hit is
`public, max-age=3600` and a miss is `no-store`; the proxy states no cache policy at all, because it runs
before `buildMarkdownPage` and cannot know whether the page exists.

`Vary: Accept` is on both branches. The body served under an HTML URL depends on the `Accept` header, so a
shared cache keyed on the URL alone would hand the Markdown twin to the next visitor asking for HTML.

**The HTML half of that pair does *not* carry `Vary: Accept`, and that is a known gap rather than an
oversight.** The app itself is safe: the proxy runs before any cache lookup, so a markdown request is
rewritten and never reaches the HTML cache entry, but an intermediary cache could store the HTML for
`/planner` keyed on the URL alone and then serve it to a client asking for markdown. Closing it means adding
`Vary: Accept` to `SECURITY_HEADERS`' `source: '/(.*)'` in `next.config.ts`, which applies to every asset and
fragments the CDN cache on a header browsers send in wildly varying forms. That is a hit-rate decision with a
real cost, not a refactor, so it is written down here instead of being made in passing.

`localePrefix` is `as-needed` with `en` as the default ([`src/infrastructure/i18n/routing.ts`](../infrastructure/i18n/routing.ts)), so English
URLs carry **no** `/en` prefix while the others do; `localePath` and `localeAlternates` in
[`src/infrastructure/i18n/utils/url.ts`](../infrastructure/i18n/utils/url.ts) know it.

**`[locale]/layout.tsx` serves the locales its `generateStaticParams` returns and nothing else.** It exports
`dynamicParams = false`, so a first segment that is not a locale answers 404 at the router, before any layout runs,
on every prerendered route. The one route that can still hand it a segment no locale claims is the catch-all, reached
without the proxy by a path with a dot or under `/api`; the layout narrows the segment through `resolveLocale` and
renders that request in the default language, and the catch-all's page answers 404. The `(marketing)` layout narrows
the same way, so the shell around that 404 is the default language's too. See *Unknown URLs* below.

Every page and layout under `[locale]/` that reads translations **from the request locale** calls
`setRequestLocale(locale)` first; the `legal/` pages and `payment/confirmation/page.tsx` pass the locale to
`getTranslations` instead (`getTranslations({ locale, namespace })`). next-intl's `Link` reads the request locale
whatever the page passes, so the internal links `createRichLink` renders on `privacy-policy` and `cookie-policy` read
the value `legal/layout.tsx` sets.

## The route groups

Groups do not affect the URL: `(app)` and `(marketing)` exist purely to give different chromes.

**`(marketing)`** has a group-level `layout.tsx` (header, footer, toaster, and the quick start dialog the header's
trial action opens, mounted here so one instance serves every trigger on the page), its own `error.tsx` and
`not-found.tsx`, and `[...rest]/page.tsx`, the catch-all that answers every path under a locale no other page
claims. Its pages are fully static: they take the locales from the root layout's `generateStaticParams`, and
indexability comes off `SITE_ROUTES` rather than out of the page: the homepage's row says indexable, every `legal/`
row says it is not.

**`(app)`** has *no* group-level layout. The sidebar shell lives one level down in `planner/layout.tsx`,
so `payment/confirmation/` deliberately renders bare; a Stripe return should not come back into the
planner chrome. The confirmation route renders per request, as the catch-all does: it reads
`searchParams`, runs the `confirmation` Effect program and has a `loading.tsx` for the round trip. No page in
`(app)` calls `notFound()`, so the group has no `not-found.tsx`; a page there that starts calling it needs one
beside it, or Next draws its built-in 404 inside the root layout.

**`planner/layout.tsx` mounts the app's only `SidebarProvider`, and [`AppSidebar.tsx`](../ui/modules/sidebar/AppSidebar.tsx) mounts
none**: it returns a fragment and takes the context from here, so every consumer (`SidebarTrigger`, `Logo`,
`ManagementBar`, `StoresInitializer`) reads the same sidebar. `Sidebar.test.tsx` asserts the mount site is unique.

## Metadata

A route's metadata is the one-line `routeMetadata` call in its `page.tsx`; see *SEO files* below.

**The shape lives in one module; each row supplies only what its route knows.** `buildMetadata` under
`@infrastructure/seo` owns `metadataBase`, the `alternates` pair, `openGraph`, `twitter`, the `robots` block
and `other`. `routeMetadata` resolves `siteUrl` through [`getPublicEnv.ts`](../infrastructure/services/env/getPublicEnv.ts), translates the row's `titleKey`
and `descriptionKey` in the `metadata` namespace, and passes strings: `title`, optional `description` and
`keywords`, and a **required `route`**. Rules are derived rather than repeated: `openGraph` appears when there
is a description, and `images`/`twitter`/`keywords` only when the route is indexable.

`indexable` is a pure function of the path, so `buildMetadata` calls `isIndexable(route)` itself and
`SITE_ROUTES` is the only thing that decides. `route` is required, so no page canonicalises through a `'/'`
fallback, and a new route cannot skip the `alternates` block and ship a URL per locale competing for the same
ranking.

## API route handlers

| Route | Method | What it does |
| --- | --- | --- |
| [`api/payment/route.ts`](./api/payment/route.ts) | POST | Creates a Stripe PaymentIntent for a Donation. `createPaymentRequest` rate-limits on the client address (`resolveClientIp`) before it reads the body |
| [`api/payment/activate/route.ts`](./api/payment/activate/route.ts) | GET | Stripe's `return_url`. Activates Premium and redirects to the confirmation page with the cookie already set; see *The redirect hand-off* below |
| [`api/webhooks/stripe/route.ts`](./api/webhooks/stripe/route.ts) | POST | Verifies the `stripe-signature` header, then hands the event to `processWebhookEvent`. Reads the **raw** body via `request.text()`; parsing it as JSON would break signature verification |
| [`api/check-session/route.ts`](./api/check-session/route.ts) | GET, POST | GET verifies the premium cookie; POST activates Premium from an email, optionally with a payment key (read through `paymentIntentIdSchema`: one that is no payment intent id answers 400 `invalid_payment_reference`), and sets the cookie. GET treats "did not verify" and "could not verify" differently: see *The GET half of check-session distinguishes did not verify from could not verify* below |
| [`api/contact/route.ts`](./api/contact/route.ts) | POST | Contact form submission, through `sendContactRequest`. No IP rate limit: `sendContactEmail` refuses a sender inside the cooldown or a repeated message; see [`../application/use-cases/AGENTS.md`](../application/use-cases/AGENTS.md) |
| `api/markdown/route.ts` | GET | Renders the Markdown twin of a page via [`buildMarkdownPage.ts`](../infrastructure/markdown/buildMarkdownPage.ts). Only reached through the proxy rewrite, and only *drivable* through it: the pathname comes from the `x-markdown-path` header, never the query string |
| [`api/health/route.ts`](./api/health/route.ts) | GET | Liveness probe. Answers `status` and `timestamp` and nothing else |

A flow behind more than one transport (payment, contact, Premium activation) runs in its operation under
`@infrastructure/api/operations`, which provides `ApplicationLayer`, maps every tagged failure through
`describeFailure` and hands the route an outcome that carries the status; the route only puts it on a response. The
Stripe webhook and the `GET` of `check-session` run their own program. Error bodies carry the `ApiError` constants from
[`src/infrastructure/api/errors.ts`](../infrastructure/api/errors.ts), and a JSON body is read with `parseJsonBody`
([`api/parseJsonBody.ts`](../infrastructure/api/parseJsonBody.ts)) inside the program, so a malformed body fails as a
`ValidationError` carrying `invalid_body` and maps onto the same 400 as a schema violation. Work that must not delay the
response (the payment record and its status, the contact row's message id) runs inside Next's `after()`.
`check-session`, `health`, `payment` and `contact` respond through `noStore`
([`src/infrastructure/api/response.ts`](../infrastructure/api/response.ts)), and each one's `route.test.ts` asserts
`no-store` on its branches through the real one.

## The GET half of check-session distinguishes *did not verify* from *could not verify*

`api/check-session`'s `GET` answers 200 with `{ premiumKey: null, email: null }` on a `SessionError` rather
than a status, because an expired token is a normal state and not a failure. That is true of *one* of the
conditions `verifySession` can hit: an expired token, a bad signature and a rotated `JWT_SECRET` fail the
same way, and so does an **absent** `JWT_SECRET`, because `getJWTSecret()` throws synchronously inside the
`Effect.tryPromise` thunk and Effect routes a sync throw through the same `catch`. One branch for all of
them would log every live session holder out when a variable drops from the environment, **delete their
cookie on the way**, and emit nothing.

The split is made at the source rather than in the route.
[`session.ts`](../infrastructure/services/premium/session.ts) throws `MissingJWTSecret` out of
`getJWTSecret`, and [`sessionErrors.ts`](../infrastructure/services/premium/sessionErrors.ts) beside it owns
the whole vocabulary: that sentinel, `SessionConfigurationError`, `isSessionConfigurationError` and the
`wrapSessionError` both `Effect.tryPromise` blocks hand to `catch`. `SessionConfigurationError` is a subclass
of `SessionError` adding no members, the same shape
[`serverService.ts`](../infrastructure/clients/payments/stripe/serverService.ts) uses for
`WebhookConfigurationError`, and for the same reason: the `_tag` is unchanged, so every caller's error
channel, `TaggedFailure` and `describeFailure` are untouched, and `isSessionConfigurationError` narrows where
the difference matters. It sits in its own file because the classification is what the route reads, and
importing it should not pull `jose` and the signing path in behind it. The policies that follow from it:

- **did not verify**: the token is expired, malformed or signed by something else. Clear the cookie, stay
  silent, answer 200. Normal.
- **could not verify**: `JWT_SECRET` is absent, so nothing about the token was established either way.
  **Keep the cookie** and log at error. Keeping it is the point: the moment the variable comes back the
  session works again, and the operator gets a line instead of a support ticket.

This changes nothing about what the cookie gates.
[ADR 0007](../../../../docs/adr/0007-persisted-client-state-is-obfuscated-not-encrypted.md) is about the threat
model, not observability.

**A rotated secret lands in the silent branch and cannot be lifted out of it.** Rotation makes every live
token fail the MAC, which is byte-for-byte the failure a forged token produces, so no per-token evidence
separates them. And `GET` carries no rate limiter, so logging signature failures at error would hand an
anonymous caller the log budget. The configuration branch catches the absent variable, which is the half that
is decidable. Do not "complete" the split by promoting a signature failure to `SessionConfigurationError`.

**The `GET` provides `ApplicationLayer` for that log line**, which goes through the `LoggerService` tag like
every other route's. Every Live layer is `Layer.sync` and reads no environment at construction, so providing
them costs a closure each.

## The redirect hand-off

Some payment methods (iDEAL, Bancontact, P24, EPS, and any card that needs a redirect for 3DS) send the
payer to their bank instead of confirming inline. Stripe then resolves `confirmPayment` with **no**
`PaymentIntent`, so [`src/ui/adapters/payments/checkout.ts`](../ui/adapters/payments/checkout.ts) cannot activate anything: the browser has already
navigated away. Everything those payers get, they get on the way back.

`api/payment/activate/route.ts` is that way back. It is the `return_url` ([`premium/CheckoutForm.tsx`](../ui/modules/premium/CheckoutForm.tsx) builds
it), so Stripe appends `payment_intent`, `payment_intent_client_secret` and `redirect_status` to it. The
handler activates Premium, sets the cookie on a redirect response and sends the payer on to
`payment/confirmation`. The cookie is therefore already set when that page renders, which is why the page
stays a server component with no activation of its own. A page cannot write a cookie during render; only a
route handler or a server action can, and that constraint is what decides this shape.

**It is a GET that grants an entitlement**, which is exactly the thing to be careful about, so it carries
guards:

- **The client secret is required and verified, by the type as well as by this route.**
  `activateWithPayment` takes `{ paymentIntentId, clientSecret }` with both required, the id as a `PaymentIntentId`
  that the handler reads through `paymentIntentIdSchema` inside the program (a malformed one is a `ValidationError`,
  so no cookie and `activation=failed`, as an id Stripe refuses already was), and compares the secret
  against the retrieved intent's own `client_secret` through `matchesClientSecret`
  ([`src/infrastructure/services/premium/activation.ts`](../infrastructure/services/premium/activation.ts)), in constant time and length-first. Without it,
  anyone holding a leaked payment intent id could mint a session. The length check is not tidiness: the loop
  runs over the expected secret's length, so without it any string that starts with the secret would pass.

  [`activatePremium.ts`](../application/use-cases/activatePremium.ts) exports one entry point per caller over one private implementation,
  `activateWithPayment({ paymentIntentId, clientSecret })` for this route and
  `activateWithClaimedPayment({ paymentIntentId, expectedEmail })` for the `POST /api/check-session`
  recovery path, so neither guard is optional. [ADR 0008](../../../../docs/adr/0008-premium-derived-from-payment.md) accepts that the recovery path grants
  Premium to whoever types an address with a succeeded payment behind it.
- **`redirect_status` short-circuits.** Stripe says whether the redirect succeeded; if it did not, the
  handler never calls Stripe at all.
- **Rate-limited on the client address** (`resolveClientIp`), through the same `checkRateLimit` the payment
  route uses.
- **Never cached**, through an explicit `no-store` header on the redirect, because the response carries a
  `Set-Cookie`. It declares no `export const dynamic`: the route is dynamic by construction, and the header
  is the whole mechanism; `sitemap.ts` is the one route that declares it.

**Failure is logged once, by the operation.** Both transports go through `activatePremiumRequest` in
[`@infrastructure/api/operations`](../infrastructure/api/AGENTS.md), which owns the deferred hand-off, the tag→status map and one log line
per failure: `warn` for a refusal the payer caused, `error` for Stripe, the session and the database. The
route keeps only what is its own: the redirect, the cookie and the `no-store` header.

The redirect names a failure in the `activation` query parameter, `failed` (`ACTIVATION_PARAM` and
`ACTIVATION_FAILED` in [`@application/dto/payment/types`](../application/dto/payment/types.ts)), and names a success
by leaving it out. Failure is never silent and never a lie: the page then renders `premiumActivationFailed`: the payer
is told their money went through and their access did not, instead of the page claiming Premium is active.

The session cookie is `sameSite: 'strict'`, so the confirmation page must **not** infer success from the cookie
being present: the payer arrives through a chain that started cross-site and the browser may withhold it on
that hop. The `activation` query parameter is the signal; the cookie is the entitlement.

**A success also sets the activation proof, a one-shot cookie the confirmation spends.** `setActivationCookie` in
[`@infrastructure/services/premium/cookie`](../infrastructure/services/premium/cookie.ts) writes `ACTIVATION_COOKIE`
(`premium-activation`) beside the session cookie: readable by script, `sameSite: 'strict'`, `path: '/'`, for
`ACTIVATION_PROOF_LIFETIME_SECONDS`. It carries no identifier and grants nothing; it says that this browser has an
activation nobody has reported yet, and the client deletes it in the same task that reports it, so it is the one thing
that tells the first arrival from a reload, a revisit or a return with `localStorage` cleared. Script reads it because
an HTTP-only proof could be spent only by a request, and a reload between the server spending it and the page reading
the answer would lose the report.

**The store does not pick that cookie up on its own, which is why the page mounts
[`src/ui/modules/premium/PremiumSessionSync.tsx`](../ui/modules/premium/PremiumSessionSync.tsx).** `checkExistingSession()` returns early unless
`needsSessionCheck` is set, and only rehydration raises that flag, only when `lastVerified` is missing or
over 24 hours old: false for any donor who opened the planner before donating, since `PremiumFeature`'s own
mount stamps it. [`PremiumFeature.tsx`](../ui/modules/premium/PremiumFeature.tsx) calling `checkExistingSession()` unconditionally therefore does
nothing for the payer who has just come back. `PremiumSessionSync` renders `null` and calls the premium store's
`confirmActivation()` once on mount: a `checkExistingSession(true)` that, once the answer holds a session, spends the
activation proof and reports `premium_activated` when the proof was there and the answer moved this device from free to
Premium, which is how a redirect payer is counted the way `setPremiumStatus` counts one who paid in the page. It
leaves the address alone. The proof is what makes one report per activation: a reload while the call is in flight
finds the proof unspent and reports, a reload after it, a revisit, a return through the history and a return with
`localStorage` cleared find it spent and restore the session silently, and a payer who leaves for another page before
the call settles is reported where the call lands, since it lives in the store. Without a session in the answer the
proof stays for a later load. `PremiumSessionSync.activation.test.tsx` walks each of those cases over the real store,
with a fresh module graph per page load. The component activates nothing (the cookie is already set, server side, before this page renders); it only invalidates a
client-side cache, which is the one thing a server component cannot do. Without it a redirect donor is charged, holds a
valid cookie, is told Premium is active, and finds every feature blurred.

## The `.well-known` catch-all

`.well-known/[...slug]/route.ts` is a lookup table, not a router: it joins the slug segments and asks
`lookupWellKnownDocument` for an exact key (`api-catalog`, `mcp/server-card.json`, `agent-skills/index.json`),
each backed by [`apiCatalog.ts`](../infrastructure/well-known/apiCatalog.ts), [`mcpServerCard.ts`](../infrastructure/well-known/mcpServerCard.ts) or [`agentSkillsIndex.ts`](../infrastructure/well-known/agentSkillsIndex.ts) in `@infrastructure/well-known`. Anything
else is a 404. The table is a `Map` behind `lookupWellKnownDocument(slug)` in
[`documents.ts`](../infrastructure/well-known/documents.ts), and the agent-skills test looks every url the index
advertises up through it.

These paths contain a dot, so the proxy matcher excludes them; they never see locale negotiation.

**The folder's leading dot hides it from TypeScript's `**` glob,** so `apps/web/tsconfig.json` names
`src/app/.well-known/**/*.ts` in its `include`; without that line `pnpm typecheck` and `next build` never type the
handler or its test.

**`security.txt` is not one of its documents.** `/.well-known/security.txt` is
[`public/.well-known/security.txt`](../../public/.well-known/security.txt), and the static layer answers it before
this handler on both targets: `next start` serves the public folder ahead of a dynamic route, and on the Worker,
Workers Static Assets answers a path that matches a file in `.open-next/assets` before the Worker runs. The handler
would answer that slug with its JSON 404; `e2e/.well-known/well-known.spec.ts` asserts the `text/plain` answer.

**The skills index advertises only what this handler serves.** [`well-known/slugs.ts`](../infrastructure/well-known/slugs.ts) holds the slugs and
`wellKnownUrl`, `well-known/documents.ts` maps each slug to its content type and builder, and the index
interpolates the same constants. An entry that describes a *behaviour* rather than a served document carries
no `url`, and none carries a digest, because none of these is a file whose bytes could be hashed.
[`agentSkillsIndex.test.ts`](../infrastructure/well-known/agentSkillsIndex.test.ts) asserts every advertised URL resolves to a served key.

The route owns the envelope: the document's `Content-Type`, and a cache policy on both branches, the 200's
`WELL_KNOWN_CACHE_CONTROL` (`public, max-age=86400`) and the 404's `WELL_KNOWN_MISSING_CACHE_CONTROL` (`no-store`),
declared together in `slugs.ts`. A 404 with no `Cache-Control` is heuristically cacheable under RFC 9111, and this one
offers no `Last-Modified` to bound the guess.

## Error and not-found boundaries

| File | Catches |
| --- | --- |
| `[locale]/(marketing)/error.tsx` | Errors in marketing pages. Renders inside the marketing layout, so it emits bare content: header and footer are already there |
| `[locale]/error.tsx` | Everything else under `[locale]/`, including the whole `(app)` group, which has no boundary of its own. Wraps its content in a full-height shell because there is no chrome around it |
| `global-error.tsx` | Failures of the root layout itself. React has unmounted the layout, so this file renders its own `<html>`/`<body>` and re-applies the font variables |
| `[locale]/(marketing)/not-found.tsx` | `notFound()` raised inside the marketing group, which the catch-all `[...rest]/page.tsx` raises for every unknown path under a locale. Renders the 404 view in the request's locale, inside the marketing shell |
| `global-not-found.tsx` | URLs no locale claims, so no layout ran: a first segment that is not a locale on a prerendered route (`/missing.txt`). Enabled by `experimental.globalNotFound` in `next.config.ts`; static, in the default language, and it reads nothing off the request |

`global-error.tsx` bundles **only** [`en.json`](../ui/i18n/messages/en.json) and hard-codes `lang="en"` on the document. That is
deliberate: pulling every catalogue into the root bundle would cost every route roughly 500 KB for a
page most users never see. Do not "fix" the mismatch between the URL locale and the rendered language by
importing the others. It still costs every route the whole of `en.json`, about 26 KB compressed, because a client
component's JSON import is bundled whole; sending it `clientMessagesOf` would not help, since the import is the
cost. Loading the bundle lazily is not the fix either: this page is what renders when a chunk failed to load. A
subset file derived from `en.json` at build time is the fix, and it needs that build step first.

## Unknown URLs

**Every unknown URL a locale claims is answered by `[locale]/(marketing)/[...rest]/page.tsx`, and that page only
calls `notFound()`.** A segment's `not-found.tsx` renders only for a `notFound()` thrown inside that segment, and
`global-not-found.tsx` runs with no layout, no params and no request, so it cannot know a locale; the catch-all is the
route that matches the URL and throws from inside `[locale]`, and the group's `[locale]/(marketing)/not-found.tsx`
draws the 404 view inside the marketing shell, in the request's locale. It is `[...rest]`, not `[[...rest]]`, which
would collide with the group's own `page.tsx`, and it is the one catch-all under `[locale]`; `.well-known/[...slug]`
sits outside it.

| URL | What answers |
| --- | --- |
| `/es/x`, `/de/a/b/c`, `/es/missing.txt` | The catch-all, then `(marketing)/not-found.tsx` in that locale: 404, inside the shell |
| `/en/x` | The proxy's 307 to `/x`, since English carries no prefix |
| `/x`, `/xx/x` | The proxy rewrites to `/en/x` and `/en/xx/x`; the catch-all answers in English |
| `/missing.txt` | No proxy, and `missing.txt` is not a locale, so `dynamicParams = false` answers 404 at the router: `global-not-found.tsx`, static, in English |
| `/api/x`, `/foo/bar.txt` | No proxy; the catch-all with a segment no locale claims, which both layouts narrow to the default language: English |

**A `notFound()` thrown by a page is drawn by the browser, not by the server.** React renders no error boundary on
the server, so the render of the catch-all fails its shell, and Next answers 404 with its own error document
(`<html id="__next_error__">`, the `noindex` meta and the flight data) and the browser renders the not-found boundary
from that data: `lang`, the title, the view and the shell all arrive once the page's script runs, and none of them is
in the server HTML. `global-not-found.tsx` is the one 404 whose whole document leaves the server, because the router
renders it rather than a page's error. [ADR 0024](../../../../docs/adr/0024-unknown-urls-answer-from-a-catch-all-under-the-locale.md)
records the trade-off and what a server-rendered localised 404 would take.

**The title comes from the catch-all's metadata, since a `not-found.tsx` cannot export any.** Its `generateMetadata` is
`notFoundMetadata` from `@infrastructure/seo/notFoundMetadata`, which reads `metadata.notFound.title` in the
segment's locale; `global-not-found.tsx` asks `notFoundTitle` for the same key in the default locale. The page's
`notFound()` does not stop it: the title travels in the flight data and reaches `<head>` when the browser renders.

**`global-not-found.tsx` reads nothing off the request.** It renders `<html lang>` from `routing.defaultLocale`,
imports the global stylesheet and the font class, passes that locale to every translation it asks for and to its own
`NextIntlClientProvider`, and calls `setRequestLocale` with it, so the `Header` and `Footer` it draws around the view,
which read the request locale as on every page, translate in the default language without a header being read. It
mounts the quick start beside them, as the marketing layout does, so the header's trial action opens it.

The contract suite holds the three rules: one catch-all under `[locale]` and nothing in it but `notFound()`,
`dynamicParams = false` on the root layout and no other `generateStaticParams` under `app`, and no `headers()`,
`cookies()` or `x-next-intl-locale` in `global-not-found.tsx`.

## Cloudflare request context

`getCloudflareContext()` is read here and in server actions, never in a use-case
([ADR 0004](../../../../docs/adr/0004-cloudflare-workers-as-deployment-target.md)). In this folder the only direct readers are
`api/markdown/route.ts` and `.well-known/[...slug]/route.ts`. `api/contact/route.ts` reaches it through
[`getRequestPublicEnv.ts`](../infrastructure/services/env/getRequestPublicEnv.ts), the per-request reader it shares with the contact server action; `sitemap.ts`,
`robots.ts`, `routeMetadata` and the four `legal/` pages reach it through `getPublicEnv.ts`, the async reader
that also works at build.

The `{ async: true }` form is not interchangeable with the bare call, but the split is not request versus
no-request. Only the async form works where there may be no request, so everything evaluable outside one
(`sitemap.ts`, `robots.ts`, the `.well-known` handler, `getPublicEnv.ts`) must use it.
The reverse does not hold: `api/markdown/route.ts` uses the async form and only ever runs inside a GET,
because the async form is always safe. `api/contact/route.ts` uses the sync one. Copying a *sync* call into
a prerendered path is the failure mode to watch for; copying an async one costs nothing. Use-cases receive
`{ siteUrl, contactEmail }` as plain values.

## SEO files

**One table says which routes exist, which are public, and what each is called.** `SITE_ROUTES` under
`@infrastructure/seo` carries a `path`, an `indexable` flag, the sitemap hints and the `metadata.*` message
keys, and its readers derive from it: `sitemap.ts` emits the cross-product of the locales and
`indexableRoutes()`, `buildMetadata` resolves `isIndexable(route)` for itself and gives a private row
`noindex, nofollow`, `buildMarkdownPage` looks the title and description up through `findRoute`, and
`routeMetadata` builds the whole `generateMetadata` from the row.

**`robots.ts` disallows nothing, and that is what keeps the private routes out of the index.** A crawler obeys a
`Disallow` by never fetching the page, so it never reads the page's `noindex`, and a URL other pages link to can be
indexed without its content; the `noindex` only works on a page the crawler may fetch. `/_next/static/` stays open
for the same kind of reason: it holds the scripts and stylesheets every page renders with, and a crawler that cannot
fetch them cannot render the page. The private routes stay out of the sitemap, and their `noindex` does the rest.

**Adding a route is one row and one line.** A route file is:

```ts
export const generateMetadata = routeMetadata('/legal/privacy-policy');
```

`routeMetadata` takes a `RoutePath`, the literal union of the table's own `path` values, so a typo is a
compile error rather than a silent fallthrough. `routeFor` is what makes the lookup total where `findRoute`
cannot be: it indexes a record derived from `SITE_ROUTES` and keyed by that same union, so it returns a row
rather than `row | undefined`. The one cast in [`routes.ts`](../infrastructure/seo/routes.ts) is where that record is built, and it is safe
because the table is the only source of both its keys and its values.

[`routeMetadata.test.ts`](../infrastructure/seo/routeMetadata.test.ts) holds the table to two properties: no two routes share a `titleKey`, and
every key resolves to a real message in `en.json`. What `buildMetadata` does with the strings is
[`buildMetadata.test.ts`](../infrastructure/seo/buildMetadata.test.ts)'s.

`SITE_ROUTES` is declared `as const satisfies readonly SiteRoute[]`: the literal `titleKey` types are what let `t()`
reject a typo in a message key at compile time, in `routeMetadata` and in `buildMarkdownPage`'s `createTranslator`
alike, and widening them to `string` compiles and fails at runtime with a blank heading.

`isIndexable` **fails closed** (a path with no row is treated as private), so the failure mode of forgetting
the table is a page missing from the sitemap, not a private page advertised to crawlers. [`routes.test.ts`](../infrastructure/seo/routes.test.ts)
pins that, and [`robots.test.ts`](./robots.test.ts) pins that `robots.txt` disallows nothing.

Both files resolve the base URL from the Cloudflare env rather than a constant. Only `sitemap.ts` gets the
host it is actually served from, though: `robots.ts` is prerendered, so it bakes whatever the build resolved;
see *Deploy* in the package guide, [`../../AGENTS.md`](../../AGENTS.md).

## Structured data

[`src/ui/modules/shared/seo/JsonLd.tsx`](../ui/modules/shared/seo/JsonLd.tsx) exports its components, mounted on different pages on purpose.
`JsonLd` carries the `WebApplication` and `Organization` schemas and sits on `/planner`; `FaqJsonLd` carries
the `FAQPage` schema and sits on the homepage, **because that is the page that renders the FAQ**: search
engines expect the marked-up questions to be visible on the page carrying the markup.

The Premium offer states a `priceSpecification` with a `minPrice`, not a fixed price, because Premium is
unlocked by a Donation the payer chooses, between `AMOUNT_MIN` and `AMOUNT_MAX` in
[`src/application/dto/payment/schema.ts`](../application/dto/payment/schema.ts). `MINIMUM_DONATION` reads `AMOUNT_MIN` out of that schema, so they
cannot drift.

## Fonts

`fonts.ts` declares Bricolage Grotesque, Space Grotesk, Instrument Serif and JetBrains Mono, each with a
`--font-*` CSS variable and `display: 'swap'`, and joins their `.variable` classes into `DOCUMENT_BODY_CLASS`.
The document-rendering files put that class on `<body>` (`[locale]/layout.tsx`, `global-error.tsx` and
`global-not-found.tsx`), and a new document-rendering file must do it too or it will render in the fallback
stack. The variables are consumed by the Tailwind theme in `@styles`, never by class names in this folder.

## Testing

`fonts.ts` holds configuration and no behaviour, and [`vitest.config.ts`](../../vitest.config.ts) leaves it out of coverage. Metadata is
not tested here: each page is one `routeMetadata(path)` call, and `routeMetadata.test.ts` owns the behaviour.

Handler tests keep the `await import('./route')` after the mocks: `vi.mock` is hoisted above a static import, but its
factory then runs before the test file's own `const`s exist, so a factory that closes over one throws (`vi.hoisted` is
the other way out). [`api/health/route.test.ts`](./api/health/route.test.ts) runs the real `noStore`.

## Gotchas

- **The root layout and the 404 document opt into `viewport-fit=cover`, and each element pinned to an edge pays for it.**
  `[locale]/layout.tsx` and `global-not-found.tsx`, the two files that render `<html>` through a layout or a
  convention Next reads a `viewport` from, export `viewport: { width: "device-width", initialScale: 1, viewportFit:
  "cover", interactiveWidget: "resizes-content" }`; Next's own default is the first two, and the export replaces it, so
  they are spelled out. `interactiveWidget: "resizes-content"` shrinks the layout viewport with the on-screen keyboard,
  so the page, the planner's bottom drawer included, is laid out in the room above the keyboard rather than under it. A page drawn
  under the notch with no inset on its pinned elements puts text beneath it, so a new `fixed` or `sticky` element, or
  a full-width band, takes `env(safe-area-inset-...)` as the sidebar, drawer, toaster and banner do (see
  [`../ui/modules/AGENTS.md`](../ui/modules/AGENTS.md)). `layout.test.tsx` and `global-not-found.test.tsx` pin the export.
  `global-error.tsx` is a client component, which cannot export `viewport`, so its document keeps Next's default and
  its insets stay 0; the shared `ErrorContent` it renders is padded with the same `env()` terms and is unaffected.
- **Every route shell owes the skip link a landmark.** `[locale]/layout.tsx` renders `SkipToContent` on
  every page, and its `href` is built from `MAIN_CONTENT_ID` in
  [`../ui/modules/layout/SkipToContent.tsx`](../ui/modules/layout/SkipToContent.tsx). The shells carry that
  id: `[locale]/(marketing)/page.tsx`, `[locale]/(marketing)/legal/layout.tsx`,
  `[locale]/(app)/payment/confirmation/page.tsx`, and, through the modules they compose,
  `ErrorContent.tsx`, `NotFoundContent.tsx` and `AppSidebar.tsx`. A new shell that renders its own top-level
  container needs it too, or the link is dead on that route; `SkipToContent.test.tsx` scans for the
  declaring files and fails when the set changes.
- **More than one guard protects the confirmation page.** The proxy redirects when `payment_intent` is
  absent, and `page.tsx` redirects again when it is absent or empty (`?payment_intent=` passes the proxy's
  `has()`). The page reads the query through `paymentConfirmationQuerySchema.validate`, because Next hands a
  repeated parameter over as an array, which `has()` passes too: a repeated `payment_intent` would reach Stripe as
  an array, and a repeated `activation` compares unequal to `failed` and would claim Premium is active. A query
  that fails the schema reads as empty, so it redirects home like a missing `payment_intent`, and the check is
  what narrows `payment_intent` to a string. Before `confirmation` runs the page reads that string through
  `paymentIntentIdSchema` with `zodParse` inside the same program, because `confirmation` takes a `PaymentIntentId`:
  one that is not a payment intent id answers `null`, which is the failure card, without a Stripe call.
- **A path beginning with two slashes reaches the proxy's redirect.** `config.matcher` excludes, beyond `/api`,
  `/_next` and `/_vercel`, only a **literal** dot, so `//1234567890/payment/confirmation` arrives, and a leading `/%2e`
  is stripped as a dot segment after the match, leaving the doubled slash behind; `new URL(homePath, request.url)`
  would read it as protocol-relative. The proxy assigns the target to `new URL(request.url).pathname` instead, and
  `src/middleware.test.ts` asserts the origin survives.
- **`api/health/route.ts` is public and unauthenticated**, and `.well-known/api-catalog` advertises it.
- **The proxy's Markdown rewrite trusts `config.matcher` to keep internal paths out.** The matcher
  excludes `/api` and every dotted path, so `/.well-known/*` and the other route handlers never reach the
  proxy at all; the rewrite branch has no guard of its own. Widening the matcher means adding one, which is
  what the `config matcher` block in `src/middleware.test.ts` is there to catch.
- **The planner page imports its sections through `next/dynamic`, and that does not keep them out of the first
  load.** A `dynamic()` import that is rendered on the server is fetched and run at hydration like any other
  chunk, so `CalendarList`, `Summary`, `Legend`, `Roadmap` and `Contact` are in the planner's first load in one
  chunk of about 20 KB compressed. What keeps the first load small is what those sections import: the
  `date-holidays` dataset and the PDF export's Effect runtime are imported when they are used, and each `dynamic()`
  modal is mounted only once it has been opened (`useHasOpened`).
