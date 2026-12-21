# apps/web/src/ui/modules

`*Client.tsx` means one of two things here: a `'use client'` shell that `dynamic()`-imports the real component with
`ssr: false`, or the interactive half of a server/client pair whose server sibling reads the data. `*Fixture.tsx` is a
skeleton placeholder, not a test fixture.

## The quick start

- The header's resume link checks only that the holidays store's key exists, through
  `application/stores/storedPlan.ts`, never by parsing it: the blob is obfuscated and reading it would pull the whole
  holidays store into the homepage. The server snapshot is `false`, so the prerendered header offers the trial.
- The year chips come from the prerender, so they follow the build rather than the visitor's clock until the next
  deploy.
- The inline form's box has a `min-h` per breakpoint equal to the form's rows at that breakpoint, so a change to the
  form's grid changes it too.
- Both forms finish through `startPlanning.ts`, the setters in the order that survives `setCountry` clearing the
  Region. The dialog edits a draft seeded in a `useState` initialiser and writes the store once, on the last step;
  Base UI unmounts the popup on close, which resets the draft.
- `QuickStartClient.tsx` mounts `PremiumModal` because the marketing layout mounts none, and a gated control whose
  click opens nothing reads as broken.
- A finish closes through the store and fires no `onOpenChange`, which is why it is never counted as
  `quick_start_abandoned`.

## Tracking

- `track()` is called from the handler where an interaction lands; the contract suite fails any other effect-run
  `track()` than `Contact.tsx`'s `contact_opened`, which counts a `#contact` view. The event catalogue is the docs
  site's observability page.
- `planner_generated` counts the plans a person asks for: a handler that changes the plan's inputs calls
  `askForPlan`, and `useCalculationsWorker.ts` reports when the answer lands, the one place that holds the inputs and
  the measured plan together. A load or a restore reports nothing.
- `upgrade_modal_opened` keeps the word `GLOSSARY.md` retires for Premium because it is a key in a Better Stack funnel
  this repository cannot see. Every `PremiumFeature` gate names its own `origin`, or it would not count as the
  planner's.

## Premium and checkout

- The Premium modal stays mounted once opened, so its auto-close handle lives in a ref that `handleClose` and the
  unmount cleanup both clear; a stray timer would close a reopened modal and reset the address being typed. It keeps
  the last feature in its own state because `closeModal` clears the store's `currentFeature` during the exit
  animation.
- `CheckoutForm.tsx` hands back exactly once: the unmount cleanup runs a pending hand-back instead of dropping it, or
  the paid checkout would reappear on the next opening. From the success on it disables Back and Pay, which would
  report a cancellation or confirm a succeeded intent.
- `StripeElementsProvider.tsx` hands `Elements` the loaded instance, never the promise, because `Elements` chains onto
  a promise and a rejection would escape uncaught. A blocked `js.stripe.com` is expected, so the failed load logs and
  tracks nothing; the tests fail any `console.error` or `logClientError` on it.
- The Elements iframe cannot read custom properties or load `next/font`'s hashed files. Its colours are `palette.ts`
  hex values (the shadow offsets are the part no test holds), and its faces come from `public/fonts/stripe/`, which
  does not follow a font upgrade in `app/fonts.ts` and needs `public/_headers`' CORS header because Stripe's origin
  fetches it. The Payment Element is pinned to `accordion` because the tabs layout shares `.TabIcon--selected` and
  wants the opposite icon colour, and the input is 16px below `lg` because mobile browsers zoom into smaller text.
- The `stack` gate's lock switches size at `lg`, which is `HolidaysTable.tsx`'s switch from cards to a table: move
  both together. It cancels Base UI's press handler so a tap opens the Premium modal without a hint. The Custom
  Holidays tab cannot be wrapped, because a tab list owns tabs alone, so it takes a `locked` prop from
  `usePremiumGate`.
- `useFormStatus` reports nothing here, since every form submits through `onSubmit`, not a form action:
  `FormButtons.tsx` takes `pending` as a required prop.
- In `DonationForm.tsx`, `NumberInput`'s wrapper is `display: contents`, so `InputGroup`'s `[&>input]` padding does
  not reach the input and the amount and salary pass `pl-2` themselves.
- `Donate.tsx`'s fixed band is `pointer-events-none` with the button `pointer-events-auto`: the `nudge` keyframes and
  `md:w-auto` can open a gap, and a viewport-wide `z-50` element is made inert by construction. Its caller passes
  `bottomClassName`; the planner's `bottom-[calc(15dvh+8px)]` is `DRAWER_SNAP.COLLAPSED` written as a literal for
  Tailwind, and the planner layout's test fails when they drift.

## Skeletons

- `bones/registry.ts` is generated: "do not edit" means do not hand-author it. Deleting a descriptor means dropping
  its import and its `registerBones` entry, which is what the next `pnpm bones:build` would emit anyway. Anything not
  derivable from the descriptors goes in `BonesProvider.tsx`, whose `configureBoneyard` runs after the registry's and
  wins.
- The CLI merges what it captured with every descriptor on disk, so a stale `.bones.json` stays registered until its
  file is deleted.
- `fixture` is build-time only and `fallback` is the run-time placeholder for a missing bone: pass both, or a bone
  with no descriptor (`express-checkout`, `inline-quick-start`) renders an empty container.

## Gotchas

- A fixed, sticky or full-bleed element carries its safe-area inset (`px-safe-*`, `p-safe-*` or an
  `env(safe-area-inset-*)` term), and its test pins it. The footer opts back out inside the planner because
  `SidebarInset` already clears the insets. The core primitives' rules are in [`core/AGENTS.md`](./core/AGENTS.md).
- `focus:outline-none` also kills the ring: `:focus-visible` is a subset of `:focus`, so a later
  `focus-visible:ring-*` does not bring it back.
- The footer's legal links wrap from `sm` because eight in one row are wider than the planner's column at `lg` in
  every bundle and than a tablet in German and French.
- vanilla-cookieconsent dispatches its `cc:*` events on `window`, never `document`.
- The library keeps `acceptedCategory('analytics')` true while any service in it is on, so a gate asks the service:
  asking the category would grant Google Analytics to a visitor who refused it.
- `CookieConsent.tsx` reacts through its own config's callbacks and `BetterStackTracking.tsx` through the window
  events, because it cannot add a callback to another component's config. Collapsing them would move
  `updateGtagConsent` out of the callback that fires synchronously with the decision.
- The consent banner is a labelled `section`, not a dialog: it moves and traps no focus, so it must not claim a
  dialog's role (`X2`) and stays reachable by Tab (`S5`). The preferences are the dialog, and the two never render
  together.
- `PtoCalculator.tsx` keeps the total and its inputs in one state object because React bails out of an equal update,
  and a second Calculate landing on the same total would leave the caption describing the old inputs.
- `WorkdayCounter.tsx` narrows the range with `isFromToObject`, because a picker emits `{ from, to: undefined }`
  mid-selection and `"to" in date` tests the key, not the value.
- `tutorial/DriverStyles.tsx` exists for its stylesheet import, which loads with the tour; deleting the empty-looking
  module ships the CSS eagerly.
- `data-tutorial` anchors look dead and are not: a step whose anchor is missing lands on driver.js's fallback with
  nothing highlighted. `tutorial/anchors.test.ts` ties them to `TUTORIAL_ANCHOR`.
- Sidebar fields whose widget renders a `div` root (`Counter`, `Slider`) get a heading, not a `<label>`, and the widget
  names itself; their tests fail on a `<label>`.
- `useLanguageSwitch.ts` pushes the unprefixed `usePathname()` with a `locale`; rewriting the prefix by hand would turn
  `/es-guide` into `/en-guide`.
- `BRIDGE_WEEK` in `Features.tsx` is the week the card's translated copy describes; reordering it desyncs the two.
- `COUNTRY_COUNT` is the number of selectable Countries the Holiday source has a calendar for, held as a constant
  because a server component reading the source would bundle a second copy of the dataset into the Worker.
  `shared.test.ts` recounts it, so a `date-holidays` or `i18n-iso-countries` update fails until it follows.
- `pages/homepage/sections/shared.ts` is read by the docs site (`homepage.mdx`, `HomepagePatternsDemo.tsx`, and the
  docs Tailwind `@source`), so renaming an export or a class there is a change to `apps/docs`.

## Testing

- The `e2e/` suite walks one flow here, the quick start into `/planner`, so a component reached only through it is
  proven to mount and nothing more.
- A motion value read in the same tick as the event that changed it holds the old number, which passes vacuously
  against a baseline of zero; await a frame first.
- Mock the module a component imports (`boneyard-js/react`), not the package root.
