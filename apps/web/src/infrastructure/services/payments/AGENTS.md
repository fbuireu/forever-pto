# apps/web/src/infrastructure/services/payments

The payments table is also the entitlement store: a succeeded row is Premium
([ADR 0008](../../../../../../docs/adr/0008-premium-derived-from-payment.md)), so a change to
[`repository.ts`](./repository.ts) reaches the premium activation path as well as the payment one.

## The payments table

- `savePayment` is idempotent by `INSERT OR IGNORE` on the primary key, not by a read: that is what lets the webhook
  re-create a row the deferred write lost and the activation path write one the webhook has not caught up with. A
  second insert for the same intent is dropped whole, including any column the first left null.
- `updatePaymentStatus` carries `AND status != 'succeeded'`, so a late or redelivered event cannot overwrite the
  entitlement. Both functions answer whether they wrote.
- The `INSERT` names every column and binds a literal `null` to the empty ones on purpose: a `NOT NULL` column with a
  `DEFAULT` rejects an explicit `NULL` but takes the default when omitted, and the schema lives in Turso, not in this
  repo. Trimming the column list needs the real schema in front of you.
- `TursoService.query` casts without mapping, so `SELECT *` is a snake_case row; `toPaymentData` is the only place the
  columns become fields and the ISO text becomes `Date`s. A new column is invisible to callers until it is added there.
- The address is compared as `lower(trim(email))` against a normalised parameter because SQLite's `=` on `TEXT` is
  case-sensitive and email is the only key Premium is recovered by. The column-side normalisation is what still
  matches rows written before normalisation existed, and it forgoes an index on `email`; going back to a bare
  `email = ?` needs the stored values migrated first.
- The SQL spells `'succeeded'` rather than binding `PAYMENT_SUCCEEDED`; the contract suite ties every `status`
  comparison here to the constant's value ([`../../../domain/payment/AGENTS.md`](../../../domain/payment/AGENTS.md)).
- `repository.test.ts` reads the column order out of the SQL rather than asserting literal indices, so a column
  inserted mid-list fails by name.

## Stripe

- Amounts are Stripe minor units everywhere except `confirmation.ts`, which divides by 100 because it feeds a screen.
- `PAYMENT_CURRENCY` guards the promotion code too: a `minimum_amount` priced in another currency is ignored, and a
  coupon `amount_off` in another currency, or with none, is refused, because `calculateFinalAmount` subtracts it as
  euros.
- Stripe metadata values must be strings, and a value dropped from the intent's `metadata` cannot be recovered
  afterwards: every field the entitlement later depends on travels there.
- Stripe caps a metadata value at 500 characters and rejects the whole `paymentIntents.create` over it, so
  `promoCode`, `userAgent` and `ipAddress` go through `clampMetadata`. Forged and injected `User-Agent` headers exceed
  it in the wild, and a whitespace `promoCode` skips `validatePromoCode` and is written verbatim.
- `email` is not clamped and must not be: a truncated address orphans the payer as surely as a blank one. The
  `.max()` on the payment schema refuses an over-long one as a 400 before Stripe. A new free-text metadata field has
  to be decided as one or the other.
- `createPaymentSucceededEvent` trims before falling back from `metadata.email` to `receipt_email`, because Stripe
  allows an empty metadata string and `??` would accept it; a blank address would become the row's key and the payer
  could never be found again.
- Only an expanded `balance_transaction` carries the processing fee. Without the `expand`, `fee_amount` and
  `net_amount` are written null on every row, silently. `application_fee_amount` is the Connect platform fee, always
  null here, and never stands in for it.
- On the pinned API version a promotion code holds its coupon under `promotion.coupon`, not at the top level, and only
  `expand: ['data.promotion.coupon']` makes it an object. `expand: ['coupon']` is silently ignored, and reading a
  top-level `coupon` compiles and fails every valid code with `FAILED_TO_LOAD`.
- `list` passes `active: true`, so a deactivated code arrives as an empty list, and Stripe refuses to create a code or
  coupon already past its expiry: those branches fire only on objects that aged into it.
- `calculateFinalAmount` rounds to cents because `MIN_FINAL_AMOUNT` (€0.50, after the discount) compares the result:
  a 90% code on €5 is `0.4999999999999999` unrounded.
- The redemption cap is counted from our own succeeded rows, because the app sends a bare `paymentIntents.create`
  with the discount applied and Stripe's `times_redeemed` stays 0. The count runs only for a capped code, fails open
  to zero, and is best-effort rather than atomic: a promotional cap does not warrant a reservation row.
- `coupon.max_redemptions` is unenforceable: it counts across every code sharing the coupon, and the table records
  only the code typed. Enforcing it means storing the coupon id on the row.
- `confirmation` logs and returns `null` on any failure, because the money has moved and the page is a receipt, not a
  gate; a broken Stripe key shows only in the logs.

## Rate limiter

- `checkRateLimit` counts on the `PAYMENT_RATE_LIMITER` binding because Workers KV has neither compare-and-swap nor
  atomic increment, and a read-modify-write would let a parallel card-testing burst through to Stripe. Both bounds
  live in `wrangler.toml` (`period` accepts only 10 or 60).
- It fails open on errors only, so payment creation survives the limiter being unavailable.
