# apps/web/src/ui

The planner runs in the browser ([ADR 0001](../../../../docs/adr/0001-planner-runs-in-the-browser.md)), so most of
the running code is in this layer, but none of the planning logic is.

## Checkout

- A confirmation with no `PaymentIntent` is a redirect hand-off, not a failure: Stripe has sent the payer to the
  issuer, and `GET /api/payment/activate` activates the session when they return
  ([`../app/AGENTS.md`](../app/AGENTS.md), *Premium session*). `CheckoutForm.tsx` points `return_url` at that route;
  pointed at the confirmation page instead, it would tell a redirect payer Premium is active without activating it.
- Once `confirmPayment` has an intent back the card is charged, so a failure in the activation that follows is a
  post-charge failure and must not show the `internal_error` copy, which says the card was not charged. That is why
  `ConfirmPaymentResult` has `REFUSED_BEFORE_CHARGE` and `FAILED_AFTER_CHARGE` as separate cases. An activation body
  that does not name who is Premium is a post-charge failure too.
- A promo failure becomes a `PromoCodeError` only when its code is a known one; an unknown code stays a plain
  `PaymentError`, so `Donate.tsx` shows the generic copy rather than a promo title with no description.
- `adapters/session/checkSession.ts` answers `null` only for the route's own no-session body and throws for any other
  shape, because the premium store clears Premium on `null` and keeps it on a throw
  ([`../application/stores/AGENTS.md`](../application/stores/AGENTS.md)). It reaches its schemas through `import()`
  because it is in every page's first-load chunk and zod is not.
- `CalendarExport.tsx` imports the PDF export inside its click handler and never imports `effect`: a static import
  would put about 84 KB of Effect runtime into the planner's first load for one button. Its test reads the source.

## Rendering

- `StoresInitializer.tsx` and `BetterStackTracking.tsx` opt out of the server render with `use(browser())`, and the
  `<Suspense fallback={null}>` above each is required: a component that suspends with no boundary takes the server
  render down.
- `useMobile.ts` keeps its `useSyncExternalStore` server snapshot on purpose. `Sidebar.tsx` reads it, so suspending
  on it would empty the whole planner shell out of the server HTML to decide a breakpoint; the `false` snapshot
  costs one hydration correction below `lg`.
- `utils/currencies.ts` cannot declare `'use client'`: `Pricing.tsx` and the terms-of-service page are server
  components that call `amountFormatter`. A whole-euro choice reads `€10` and an amount about to be taken reads
  `€10.00`; no message carries the symbol, and `currencies.test.ts` walks every bundle for it.

## Hooks

- `useCalculationsWorker.ts` caps the auto-suggested count only to protect Removed Days: an unchanged budget caps
  the request at the Suggested Days still active, a changed one sends no cap, and with no Removed Days no cap is sent.
  The last rule is not an optimisation: after an Alternative is applied, a cap would re-plan it at its own day count
  and ratchet downwards on every later run. A cap of `0` is dropped, because the stored empty plan would otherwise
  re-derive `0` forever.
- The same hook reads `manualDays`, `removedSuggestedDays` and `currentSelection` through `getState()` inside
  `triggerCalculation`, never through its selector: `CalendarList.tsx` lists `triggerCalculation` as an effect
  dependency, so every selected field is a re-plan trigger, and a hand-edited day there would move the Suggested
  Days on every click.
- Its unmount cleanup clears `isCalculating` before it terminates the Worker, because termination drops the reply
  that would have cleared it and the holidays store is module-global.
- `useStoresReady.ts`'s effect depends on the state it sets, which costs one subscribe and one unsubscribe per store,
  not a loop: `obfuscatedStorage` is synchronous and the updater returns the same object when nothing settled. Its
  test pins the call count; leave the dependency array alone.
- `useAutoHeight.tsx`'s zero-height retry looks like a safety net and is not one: `measure` is stable and `height`
  cannot move while stuck at zero, so it runs at mount only. Making it real is a behaviour change.
- `useTutorial.tsx` waits for the first anchor's rect to hold still for three frames, never before six and at most
  90, because driver.js measures once and re-measures only on resize, scroll or click. Simpler signals fail: the
  anchor exists while collapsed (`keepMounted`), `transitionend` bubbles from a shorter descendant transition, and
  the mobile drawer's motion spring emits no CSS transition event.
- The same hook picks `openMobile` or `open` by `useIsMobile()`, since mobile never writes `open`, and destroys the
  tour on unmount because the driver client is a module singleton whose overlay would survive navigation.
- `tutorial.progressText` takes `{current}` and `{total}` as ICU values that the hook fills with driver.js's
  `{{current}}` and `{{total}}`, so a translator never writes the double braces.
