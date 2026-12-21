# apps/web/src/ui/modules/core

The design system ships to every screen's client bundle, because the planner runs in the browser
([ADR 0001](../../../../../../docs/adr/0001-planner-runs-in-the-browser.md)): a dependency added here is added
everywhere. `animate/` is this project's code, so a component from Animate UI is ported by hand rather than added
through shadcn.

## Contracts

- `RichLink` replaces a received `className` rather than merging it: a `className` replaces its
  `text-primary hover:underline` default.
- The docs site's demos import the real exports and props, so a renamed export or prop fails `pnpm typecheck` or the
  docs build, and a new icon under `animate/icons/` goes into `IconsGalleryDemo.tsx` in the same change or
  `pnpm test:docs` fails.
- The sidebar cookie's name lives in `@ui/utils/sidebarCookie`, not in `Sidebar.tsx`, because the consent catalogue
  lists it and importing the sidebar would load Motion into the consent dialog; the docs pages import the name too.
- `hasFlag` is the only DTO-typed code here. Widen it before reusing it rather than pulling in a third DTO.
- A component here cannot translate, so every accessible name is a required prop with no English default
  (`closeLabel`, `label`, `landmarkLabel`, `aria-label`, `decrementLabel` and `incrementLabel`), and type assignments
  in the tests fail a loosened prop. `Switch` and `Checkbox` require a name because Base UI renders a `<button role>`
  with none; `Slider` puts its `label` on the thumb, where Base UI's real `<input type='range'>` is, and takes no
  `id`, since its root is a `div`. `NumberInput` requires `roleDescription`, because Base UI's own is English, and
  `locale`, because it would otherwise be the browser's, which the server cannot know.

## Gotchas

- `Tooltip` mints no provider, because an inner one would shadow the delay the caller set. There is no app-wide
  provider: a tooltip outside `SidebarProvider`, `PremiumFeature`, `SidebarFieldLabel` and the planner calendar opens
  without the 200 ms delay.
- `TooltipTrigger` is Base UI's popover trigger and expects a native button. A hover-only trigger inside a control
  passes `nativeButton={false}`, `tabIndex={-1}` and `role="none"`, or Base UI makes it a focusable button. A trigger
  inside a control that reports on Enter is a real `<button>` out of the tab order, because a focused non-native
  trigger clicks too and the control would report twice. `Checkbox` and `Switch` pass `nativeButton` because Base UI
  defaults them to a `<span>`.
- `CollapsibleTrigger asChild` clones only a valid element. A node a server component passes down can arrive as a
  lazy reference, which is not one, so the first client pass draws a second `<button>`: nested buttons and an
  intermittent hydration mismatch. Build the trigger in the client module that renders the `Collapsible` and hand it
  the pieces, as `SidebarCollapsibleGroup.tsx` does.
- `SidebarProvider` is mounted once, in `app/[locale]/(app)/planner/layout.tsx`; a second would give its subtree an
  independent `open`. `Sidebar.test.tsx` walks `src/` for it.
- The rail breakpoint is written twice: `MOBILE_BREAKPOINT` (1024) behind `useIsMobile`, and the `lg:` variants on the
  rail, `SidebarInset`, the planner's `Legend` and the donate offset. They move together. It is `lg`, not `md`,
  because the 20rem rail leaves a column at `md` narrower than a phone while the planner's sections lay out by the
  viewport.
- `SidebarInset` carries `min-w-0`, because a flex item is never narrower than its content and one unwrapped row would
  scroll the page sideways and make a mobile browser zoom out. A `flex-1` that holds text inside it needs its own.
- `Sidebar.tsx` writes nothing to `document.body`: vaul sets `pointer-events: auto` on it whenever a `modal={false}`
  drawer mounts and nothing undoes it. The test fails on `document.body.style` in the file.
- Layers: desktop sidebar `z-10`, drawer overlay `z-50`, drawer and mobile sidebar `z-51`, cookie banner `z-100`
  (within reach until answered, below its preferences dialog), dialog `z-200`, popover and dropdown positioners
  `z-210`, tooltip positioner `z-220`, so a popover clears whatever surface opened it.
- Safe areas: the root layouts set `viewportFit: "cover"`. A distance from an edge becomes
  `max(<distance>, env(safe-area-inset-<edge>))`; an element flush with an edge takes the inset as padding so its
  background still reaches it. The rail's padding, its two widths and `sidebar-gap` move together or the page and the
  rail stop lining up in landscape. `Toaster` passes its insets through sonner's `offset` and `mobileOffset`, never
  CSS. A Base UI positioner's collision padding takes pixels, so popovers are not covered. The component tests pin the
  terms.
- vaul is patched to forward `modal` to the Radix dialog it wraps
  ([`patches/vaul@1.1.2.patch`](../../../../../../patches/vaul@1.1.2.patch)). Unpatched, every drawer is a modal that
  sets `pointer-events: none` and `aria-hidden` outside it, and because `ManagementBar` mounts its drawer open before
  the content commits, vaul's own reset never runs: the mobile planner stops answering taps. A vaul bump fails the
  install until the patch is regenerated.
- `DialogContent` caps itself at the viewport and scrolls inside, because Base UI locks the page's scroll. Its close
  button is absolute in the scrolling popup, so a header that runs under it reserves the room (`pr-10`).
- `Switch` renders from Base UI's `checked` and `defaultChecked`; its controlled state only relays
  `onCheckedChange`.
- `NumberInput` reads the displayed text, not Base UI's parsed number, because `NumberField` strips the group mark
  wherever it sits: Spanish `2.5` would be 25. It vetoes Base UI's value on blur when they differ, and does not clamp
  typed values ([ADR 0021](../../../../../../docs/adr/0021-numbers-a-visitor-types-are-localised-text-fields.md)).
- `Slider` draws its own split track, because Base UI's indicator sets an inline width that cannot leave a gap at the
  thumb. The segments assume a centred thumb, and pinning both insets keeps them readable in happy-dom, which drops a
  `max()` width.
- `Combobox` keys each item by `option.value` and puts the label in `keywords`: cmdk hands `onSelect` the value and
  filters on it, so Regions that share a label stay apart and the search still matches names. Its value comparison
  stays case-insensitive because a stored Country may be lower-case, and `setCountry` would otherwise clear the
  visitor's Region when they re-pick their own Country.
- `RadialNav`'s `orbitRadius` is `size / 2 - 0.5`; the half pixel keeps the rings concentric.
- `LazyMotionProvider` wraps `MotionConfig reducedMotion="user"`, because the CSS reduced-motion override cannot reach
  motion's Web Animations and inline styles. Every render root mounts it once.
- The mobile sidebar is not a Base UI dialog, so it manages focus itself and closes on Escape from a window listener.
  It is `aria-modal="false"` with no trap; a trap and `aria-modal="true"` change together.
- `MotionSlot` keys `m.create` on the child's type, so an inline-defined child remints the component each render and
  loses its animation.
- `AnimateIcon` starts its controls only while mounted, because a run outlives the icon and motion throws in
  development when unmounted controls are touched. A `try`/`catch` would hide real misuse.

## Testing

- `Combobox.test.tsx` mocks the popover, which needs layout happy-dom lacks, and keeps `cmdk` real, because cmdk
  decides what `onSelect` receives.
- `ProgressTrack` gives the track its own indicator child, so anything nested inside it is dropped:
  `ProgressOverlayLabel` is the track's sibling, and a test that nests it renders an empty bar.
