# apps/web

The planner runs in the browser, and the server holds payment and contact records and nothing else
([ADR 0001](../../docs/adr/0001-planner-runs-in-the-browser.md)). There are no accounts: the payment record is the
entitlement ([ADR 0008](../../docs/adr/0008-premium-derived-from-payment.md)).

## Commands

Each runs inside this package, and the root has a script of the same name that passes through or widens it.

```bash
pnpm dev                # next dev --turbopack
pnpm preview            # opennextjs-cloudflare build && preview (real Workers runtime)
pnpm typecheck          # tsc --noEmit
pnpm test:ut            # vitest run
pnpm test:ut:coverage   # vitest run --coverage
pnpm test:e2e           # playwright, against BASE_URL when it is set, next dev when it is not
```

```bash
BASE_URL=https://pr-123-forever-pto-development.fbuireu.workers.dev pnpm test:e2e
```

- `pnpm typecheck` never reads the incremental cache, which misses an augmentation edited in `environment.d.ts`.
- The local e2e target is `next dev`: `pnpm preview` would exercise the Workers runtime, but its `cf:build` fails on
  Windows ([ADR 0009](../../docs/adr/0009-next-16-2-pinned-by-the-cloudflare-adapter.md)), and a Workers-only failure
  such as Cloudflare Error 1101 is what the preview run in CI is for. CI points `BASE_URL` at the PR's preview, the
  same URL `_deploy-web.yml` passes as `NEXT_PUBLIC_SITE_URL`, so `e2e/sitemap.spec.ts` can assert the sitemap names
  the host it is served from.
- A preview sits behind Cloudflare Access and needs `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. Every spec
  takes `test` and `expect` from `e2e/fixtures.ts`, not from `@playwright/test`, so the token reaches the preview's
  origin alone and never Stripe, Tag Manager or another third party. No config sets `extraHTTPHeaders`, because
  Playwright sends those on every request a page makes.
- No e2e case renders an error boundary, because no URL is known to provoke one: an unknown `payment_intent` renders
  the confirmation page's own failure card, since `confirmation` types its error channel `never`.

## Environment

- Copy `.env.example`; local Worker secrets go in `.dev.vars`. `environment.d.ts` is the only typed surface the build
  uses: it hand-declares `ProcessEnv` and the global `CloudflareEnv`.
- A `NEXT_PUBLIC_*` is inlined at build time, and `PUBLIC_ENV` in `next.config.ts` fails a production build on a
  wrong one. `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_CONTACT_EMAIL` are `RUNTIME_ONLY`: they are read server-side off
  `CloudflareEnv`, which is why `wrangler.toml` declares them in `[vars]` and the build step passes neither. The
  contract suite holds `PUBLIC_ENV` to the names `environment.d.ts` declares.
- `pnpm cf:typegen` writes wrangler's inference to `cloudflare-env.d.ts`, which is reference only: read it when adding
  a binding, then widen `environment.d.ts` by hand. It stays out of git and out of the program, because its workerd
  globals replace `lib.dom`'s `Response` and call sites across the app then report `'body' is of type 'unknown'`.

## Testing

- Mock history is cleared before every test (Vitest's default), so a suite that asserts a call its top-level import
  made copies the calls into a module-scope const beside the import (`const configuredAtLoad = [...mock.calls]`).
- `testTimeout` is raised because the suite builds a fresh `happy-dom` per file, and the cases that resolve every lazy
  chunk of a page are slow under that load.
- `fakeTimers.fakeNodeBuiltins` stays off. React's `act` settles an async callback through
  `require("timers").setImmediate`, which the option fakes, so `await act(async () => …)` on fake timers waits on a
  timer nothing advances. Vitest's next major turns it on by default, so that upgrade sets it to `false` here.
- Next owns `next-env.d.ts`, and it flaps between `.next/types/` and `.next/dev/types/` with the last build or dev
  run. Leave whichever version is committed alone.
- `next build` rewrites `tsconfig.json` and writes its own default for an absent key: `strict: false` and
  `allowJs: true`. Neither explicit setting is redundant, and the contract suite asserts both.

## Conventions

- A branded primitive is `string & { readonly [fooBrand]: true }`, a plain string at run time, and the `value is Foo`
  guard beside the type is the one way to make one: no `as`, in a test either. What Stripe or a table supplied stays a
  `string`.

## Gotchas

- Trusted Types is report-only, and enforcing it is a project rather than a flag. `next.config.ts` sends
  `require-trusted-types-for 'script'` with no `trusted-types` allowlist, because guessed policy names would silence
  the violations the header collects. Enforcing it blanks the page until every sink has a policy: `JsonLd.tsx`,
  Tag Manager, Stripe, `vanilla-cookieconsent` and `boneyard-js` each write to one.
- Every build renames every Server Action, so a page from the previous deploy cannot call the current one: the new
  Worker answers `NEXT_ACTION_NOT_FOUND`. Every form that calls a Server Action hands the failure to
  `recoverFromStaleDeployment` first, which reloads the page; a new form does the same. The closure encryption key also
  rotates per build unless `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` pins it, and setting the same value on both `web-*`
  environments closes that window.
- The package version is read at runtime: the footer, the hero, the error page, `/api/markdown`, both `.well-known`
  documents, the docs site and the Better Stack release tag all import `package.json`. A release run that fails after
  the deploy leaves production serving new code under the previous version.

## Deploy

- The R2 cache serves a page only while the adapter writes the key Next reads
  (`/route-cache/<kind>/<hash of the app entry>/$/<path>`). When the two disagree every prerendered page misses, and
  with `dynamicParams = false` on the `[locale]` layout Next answers every miss with its 404. `next start` cannot show
  it; the preview's `e2e` run is the check, and a Next bump that changes the key moves the adapter with it.
- Workers Static Assets revalidate every file unless a `_headers` file in the assets directory says otherwise, so
  `public/_headers` is what caches `_next/static` for good. The Stripe font copy under `public/fonts/stripe/` gets
  `Access-Control-Allow-Origin` and no `immutable`, since its names carry no hash.
- `public/.well-known/security.txt` wins over the `.well-known` catch-all route on both targets: Workers Static Assets
  answers a matching asset before the Worker runs, and `next start` matches the public folder first.
- Logs and traces leave through `[observability.logs]` and `[observability.traces]`, whose `destinations` name
  settings in the Cloudflare dashboard holding the OTLP endpoint and its token, so no deploy carries a Better Stack
  credential ([ADR 0018](../../docs/adr/0018-the-platform-is-the-log-transport.md),
  [ADR 0017](../../docs/adr/0017-observability-is-the-platform-export.md), which supersedes
  [ADR 0016](../../docs/adr/0016-traces-reach-betterstack-by-wrapping-the-opennext-entrypoint.md)). A destination
  belongs to the account, so each environment names its own pair. `redact_query_string` stays on: it keeps
  `payment_intent_client_secret` out of the URLs the platform records.
- Wrangler inherits configuration into a named environment but never a binding, so the repeated `[[ratelimits]]`,
  `vars` and `r2_buckets` blocks are not duplication. The limiter fails open, so deleting
  `[[env.production.ratelimits]]` leaves `POST /api/payment` and `POST /api/check-session` unbounded, silently.
- `NEXT_PUBLIC_SITE_URL` is the runtime var `_deploy-web.yml` passes, per request. During `next build` there is no
  request, so the build reads `wrangler.toml`'s top-level `[vars]` and bakes `https://forever-pto.com` into what it
  prerenders: `robots.txt` and the `canonical`, `hrefLang` and `og:url` of the `[locale]` shells. A preview therefore
  advertises the production sitemap, tolerated because previews sit behind Cloudflare Access. Check the value for
  production before giving the build step an override, since production shares that build path.
- `--var` merges rather than replaces, so the rest of `[env.development.vars]` reaches every per-PR Worker straight
  from `wrangler.toml`.
- The Worker secrets ride the deploy through `--secrets-file`, and the upload is additive: a secret the file omits is
  not deleted.
- The stable `forever-pto-development` Worker, which no workflow deploys, is a hand-run `pnpm cf:build` then
  `pnpm exec wrangler deploy --env development` from this folder. It uploads no secrets, so the Worker keeps the ones
  it has.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
