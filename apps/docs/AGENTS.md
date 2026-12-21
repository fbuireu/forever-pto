# apps/docs

The site renders the app's real design-system components as React islands, styled by the app's own tokens, and
reaches the app through raw sources, never as a workspace dependency.

## Reaching into the app

- Every app path this package reaches (the `@ui` alias, relative imports, `@import`, `@source`, `package.json`, the
  bundles) has to be in `DOCS_PATHS` in `docs.yml`'s `changes` job, or the docs workflow does not rebuild when it
  changes. The contract suite derives the reach from the sources and fails a missing path.
- The suite scans every file here but the Markdown and MDX, so an MDX page takes an app constant through a demo module
  that re-exports it (`APP_LOCALES`, `PTO_CONSTANTS`), never by relative path.
- The calendar's `types.ts` and `const.ts` and the app's `infrastructure/i18n/locales.ts` import nothing, which is
  what lets the demos reach them by relative path. An import added to one of them breaks this site.
- A demo, and every module it imports, runs with no Next and no alias but `@ui`; a missing provider does not fail
  `astro check`, because `client:visible` still renders on the server: it throws during prerender and fails the build.
  `Demo.tsx` supplies `LazyMotionProvider` and `DemoIntlProvider` (`SlidingNumber` reads the locale).
- `astro.config.ts` derives the vite alias from `@ui` in `tsconfig.json`. The suite fails a `../web/` path spelled in
  `astro.config.ts`, which is why its six `locales` are written out rather than read from the app's `LOCALES`: keep the
  two lists equal by hand.
- A dead `@source` builds green and ships the demos unstyled, and `astro check` does not read CSS.
  `e2e/tailwind-sources.spec.ts` checks each directive with a probe class this package never names, read out of the
  app's source, and asserts the probe is still on the element first, so a dropped class fails as "pick a new probe".
- `src/assets/forever-pto-logo.png` is a byte copy of the app's `public/static/images/forever-pto-logo.png`, because
  `astro:assets` processes only an image inside this package, and `public/favicon.ico` is the app's
  `src/app/favicon.ico`. A new logo in the app is two files to copy here.
- The font variables the app's `fonts.ts` registers through `next/font` are declared again in `src/styles/global.css`
  over the `@fontsource` faces, because there is no Next here to inject them; the suite asserts every one is declared.
  `TypeSpecimen`'s human-readable `label` is the one spelling nothing checks.

## Styles

- The app styles arrive through `src/styles/global.css`, never through the app's `styles/index.css`, which carries
  the full `tailwindcss` and a preflight Starlight's base styles would collide with. The app theme comes first, so its
  `@custom-variant`s exist before `@astrojs/starlight-tailwind` redeclares `dark` and wins.
- The `@layer base, starlight, theme, components, utilities;` statement at the top looks removable, since the emitted
  bundle carries only `@layer starlight,theme,components;` (Lightning CSS prunes the names it already sees in
  position). Delete it and the `@theme` variables land unlayered and Starlight outranks the app's utilities.
- The slice of preflight the demos depend on is scoped to `.not-content` and written inside `@layer base`: scoping
  keeps Starlight's chrome unchanged, and the layer keeps a `bg-*` utility winning over it.
- A table wraps with `overflow-wrap: break-word`, not `anywhere`, because `anywhere` counts toward a column's minimum
  width and collapses a narrow column to one character per line. Below the sidebar breakpoint a table scrolls as
  Starlight's block does, and the generated tables' pinned `colgroup` widths apply only from that breakpoint up.
- A `pre` a component renders itself gets none of Expressive Code's chrome, so `global.css` gives it `overflow-x` and
  `min-width: 0`: the content column is a grid item, and one long line would push the page sideways on a phone.
- A card lifts on hover with `translate`, not `transform`, because `CardGrid`'s stagger positions the second column
  with a transform that a hover transform would replace.
- The app's keyframe rule holds here too: every `@keyframes` lives in `src/styles/animations.css`, which the suite
  checks. `Footer.astro` keeps its own `prefers-reduced-motion` override, because this site imports none of the app's
  reduced-motion block.
- `astro.config.ts` hands Vite an inline, empty PostCSS config. Without it Vite walks up from this package and loads
  the app's `postcss.config.mjs`.
- The viewport meta in `astro.config.ts`'s `head` replaces Starlight's own (same `name`), so it restates Starlight's
  two values and adds `interactive-widget=resizes-content`. WebKit, Playwright's included, logs that key as an unknown
  console error, which `e2e/demos.spec.ts` lets through.

## Mermaid

Fences are drawn at build time, in one headless Chromium held open for the build, with the palette read out of the
app's `global/index.css`. Do not move the drawing to the browser: that costs a visible rehydration on every page and a
megabyte of Mermaid in the bundle. The suite fails a fence whose frontmatter does not declare `look: handDrawn` and
`layout: dagre`, because GitHub draws the same source with its own Mermaid and a fence's frontmatter outranks the
renderer's config.

- Starlight runs on Sätteri, which takes mdast plugins rather than remark ones, and the MDX integration inherits the
  `markdown.processor` it is handed.
- A source Mermaid cannot parse fails the build, naming the page.
- An asterisk inside a quoted label is escaped before Mermaid reads it, because Mermaid parses each label as Markdown
  and an `<em>` inside the SVG closes it in the browser's parser. Only quoted labels are touched: outside them `[*]` is
  a state diagram's start state.
- Labels are SVG text (`htmlLabels: false`): the HTML kind is measured against a page stylesheet the renderer does not
  have.
- The two figures go out as two `html` nodes, not one string and not `raw` strings, which Sätteri parses again as
  Markdown and runs smart punctuation over (`--env` became an en dash).
- The theme is picked by `figure.mermaid-dark` and `-light` rules keyed on `data-theme`, because Starlight's
  `dark:sl-hidden` is layered and the frame's own `display: flex` outranks it.

## Testing

```bash
pnpm build && pnpm test:e2e
```

- `test:e2e` does not build, and it needs the build: `e2e/demos.spec.ts` reads its page list off `dist` while
  Playwright collects it, and Playwright collects every spec before it applies `--grep`. `playwright.config.ts`
  throws when `dist` is missing, unless `BASE_URL` is set, which is how the smoke job runs with no build.
- A demo can break in the browser and build green, which is what `demos.spec.ts` exists for. It waits for every island
  to hydrate before asserting, because a hydration mismatch is raised only then. `Demo` renders its chip outside the
  `data-demo` frame on purpose: the spec counts that frame's children.
- Under a coding agent `astro preview` daemonizes itself, because Astro detects the agent through `am-i-vibing`, and
  Playwright reports `Process from config.webServer exited early`. Run it a second time, which reuses the daemon, or
  `pnpm exec astro preview stop` first. A daemon started before a rebuild serves the previous HTML against the new
  assets, which shows as a hydration error on one page. CI detects no agent.

## Content

- `src/content/i18n/es.json` holds only strings this site changes, because Starlight ships its own Spanish bundle; the
  suite fails a key identical to the vendor's, and a `search.ctrlKey` that is more than a modifier, because Starlight
  renders the `K` itself.
- "Design system" stays English in every locale on purpose, so each of its sidebar translations restates the label.

## Analytics and consent

The wiki measures itself in the browser alone ([ADR 0019](../../docs/adr/0019-the-wiki-measures-itself-with-its-own-consent-flow.md)).
There is no observability, and there cannot be: `wrangler.toml` declares no `main`, so no script runs to trace.

- The consent module shares the library version, the `analytics` category, the `ga4` and `betterStack` service ids and
  the banner's words with the app, so a reader moves between the two; the suite compares them.
- Google Analytics uses the app's measurement id on purpose: both sites are subdomains of `forever-pto.com`, so a
  session runs from the wiki into the planner. It is one repository variable, `GOOGLE_ANALYTICS_ID`.
- Better Stack RUM uses a source of its own per stage, `BETTER_STACK_TRACKING_TOKEN` on `docs-development` and
  `docs-production`, because the app's would file wiki sessions under the app's `release`. That is why `build` in
  `docs.yml` declares an `environment:`: a job without one reads an empty string, and the one `docs-dist` artifact
  bakes one value. If `docs-production` grows a required reviewer, that gate moves onto the build.
- The tags report a floor: ad blockers filter both. `blocked:other` on the RUM POST in DevTools is an extension, not
  the CSP.
- `public/_headers` carries this site's CSP, which nothing compares with the app's. `'wasm-unsafe-eval'` is
  load-bearing: Pagefind compiles WebAssembly, and without it search says *Searching for …* forever with only a
  console `CompileError`. `font-src 'self' data:` is too: Vite inlines the smallest `@fontsource` subset as a `data:`
  URI. Cloudflare's `static.cloudflareinsights.com` beacon stays blocked on purpose.
- `vanilla-cookieconsent` hides its banner from bots, `navigator.webdriver` included, so `e2e/cookie-consent.spec.ts`
  overrides that property. Its Consent Mode cases need `PUBLIC_GOOGLE_ANALYTICS_ID` at build time, so they fail
  against a local build without it.

## Deploy

- `workers_dev` and `preview_urls` are `true` at the top level, which `[env.development]` inherits for the per-PR
  previews, so `[env.production]` sets both to `false`; inherited, they would put the published wiki on a
  `workers.dev` origin too.
- The production route is `custom_domain = true`, so wrangler provisions the DNS record and the certificate itself.
- A preview deploys with `--name pr-<n>-forever-pto-docs-development`, which mints a fresh Worker instead of updating
  the stable one.
- The top level carries production's own `name` with no route and `workers_dev = true`, so a hand-run `wrangler deploy`
  with no `--env` would overwrite docs.forever-pto.com and turn its `workers.dev` origin back on. Production deploys
  from `docs.yml` alone.
- `public/.well-known/security.txt` is this site's own, because docs.forever-pto.com is an origin of its own.
