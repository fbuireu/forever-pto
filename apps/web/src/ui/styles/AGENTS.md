# apps/web/src/ui/styles

## Cascade layers

- Line 1 of `index.css`, `@layer base, theme, animations, tutorial, vendor;`, stays above `@import "tailwindcss"`. The
  first declaration of a layer fixes its position, so Tailwind's own `components` and `utilities` are appended after
  `vendor`, which is why a utility still beats the vendor overrides.
- `tutorial` is reserved for `modules/tutorial/driver.css`, which arrives only when the tour loads. Without the slot
  that layer would be appended last and driver.js's defaults would outrank the app's tour styling, so keep it even
  though nothing here emits into it.
- `global/index.css` is unlayered on purpose: unlayered declarations outrank every layer, so the tokens win. Wrapping
  it in a layer, or reserving a slot for it, would demote every token below Tailwind's utilities. The `:root` block in
  `driver.css` stays unlayered for the same reason.
- `!important` inverts layer precedence, which is how the reduced-motion block in the early `animations` layer
  flattens animation globally. It reaches CSS only: motion animates through the Web Animations API and inline styles,
  and `MotionConfig` in `LazyMotionProvider.tsx` covers that half. Collapsible and Accordion panels take `0s` rather
  than `0.01ms`, because Base UI reads their computed durations and warns on every panel that mounts open.

## Keyframes

Every `@keyframes` lives in `animations/index.css`, kebab-case, with a caller; the contract suite enforces it in both
packages. A CSS module names its keyframe through a custom property declared on the same rule
(`--legend-item-keyframes: legend-item-in`), because Turbopack compiles modules with Lightning CSS, which scopes every
animation name the module spells, quoted or not: the animation ships as `<hash>_legend-item-in`, which nothing
declares, and fails silently. A custom property's value is the one place the compiler leaves alone.

There is no `shimmer` keyframe and there should be none: `animate: 'shimmer'` in `boneyard.config.json` names a
boneyard style, and the library injects its own `@keyframes bs-<uid>` at runtime. A keyframe by that name would look
like the skeleton animation and invite a component to wire itself to it.

## Tokens

- A colour with no token gets one in both blocks of `global/index.css` and, if a utility should exist, a mapping in
  `theme/index.css`. `@theme inline` keeps the mapping a `var()`, so the dark overrides propagate. The contract suite
  fails a colour literal outside the token modules and a custom property read that nothing declares.
- The ink on a brand fill is `--color-brand-ink` in both themes, because no brand hue is overridden in dark and
  `--foreground` flips to cream, which fails AA on those fills. `contrast.test.ts` holds it.
- A CSS module may read only the Tailwind theme variables that `@theme static` declares, because Tailwind emits its
  defaults only while some utility uses them and never compiles a module: an unrelated refactor could drop
  `--text-sm` from under `legend.module.css`.
- `palette.ts` holds the colours for consumers that cannot read a custom property (the Stripe iframe, boneyard-js,
  the PDF, the confetti); `palette.test.ts` ties them to the tokens. The email has its own palette in
  `application/email/palette.ts`, because a mail client reads no custom property.
- next-themes writes the theme as `data-theme`, which the tokens and the `dark` variant read, and as a class, which
  only boneyard-js reads (it looks for `.dark`). A stylesheet rule keyed on `.dark` would be a second source of the
  theme.
- A font family is added in `app/fonts.ts` and mapped in `theme/index.css`, both.
- `--container-8xl` exists for `max-w-8xl` on the planner page. Tailwind resolves `max-w-*` from `--max-width-*`
  first, so a `--max-width-8xl` would shadow it, and deleting it drops the class silently.

## Variants and utilities

- `@custom-variant hover (&:hover)` replaces Tailwind's, which wraps hover in `@media (hover: hover)`, so `hover:`
  applies on coarse pointers too. It is not a no-op.
- The `dark` variant matches descendants of the themed element only. `data-theme` is on `<html>`, so style the root
  through the token overrides.
- `px-safe-*` and `p-safe-*` are one `@utility` each, so a variant override such as the footer's
  `in-data-[slot=sidebar-inset]:pl-7` still beats them.
- `quiet-link` is a utility rather than a `Button` variant because most of its call sites are `Link`s. Its call sites
  drift (padding and font weight disagree with no reason).
- `hit-area-stable` keeps a lifting element under the cursor; its `position: relative` sits in `:where()` so a
  component can position itself without `!important`. `driver.css` copies the trick and `Button`'s variants by value,
  because it is compiled without Tailwind and an `@utility` cannot reach markup a library owns. Nothing checks that
  the copies follow, nor that a new `hover:-translate-*` carries the utility.
- `icon-first-line` moves the icon with `translate`, not `transform`, so motion's inline `transform` keeps working;
  an element with a `translate-*` utility takes it on a wrapper.

## Gotchas

- Tailwind scans every file git does not ignore, so `index.css` ends with `@source not` lines for tests, `e2e` and
  Markdown; a new kind of unshipped file needs one, or a class only a fixture spells ships. The contract suite builds
  the stylesheet and fails a scanned fixture.
- Biome parses these files with `css.parser.tailwindDirectives`; excluding a folder instead would drop it from
  formatting and linting alike.
- Every `section[id]` has `content-visibility: auto` with an 800px placeholder, so measuring an off-screen section
  reads 800px.
- `body` paints its glow with `background-attachment: fixed`; setting `background` rather than `background-color` on
  `body` wipes it.
- `#cc-main` is hidden, but vanilla-cookieconsent still runs and owns consent state; the app renders its own dialog.
  Do not disable the library.
- No rule may make the boneyard content wrapper `display: contents`: the CLI measures that element, and one with
  `display: contents` reports zeros, so every bone would be captured zero wide. `skeleton.test.tsx` fails on it.
