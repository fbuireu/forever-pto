# apps/web/src/application/use-cases

## Contract

- A failure mode added to a use case's `E` is mapped to a status by `describeFailure` in
  `@infrastructure/api/errors`, whose guide has the steps
  ([ADR 0002](../../../../../docs/adr/0002-effect-for-external-service-boundaries.md)). The Stripe webhook route is the
  exception: it answers 500 for anything but a `WebhookError`, which is what makes Stripe redeliver.
- Every export ends in `Effect.withSpan`, which nothing consumes, because `ApplicationLayer` provides no `Tracer`; the
  span a trace shows is the platform's ([ADR 0017](../../../../../docs/adr/0017-observability-is-the-platform-export.md)).
- Configuration arrives as plain values, because the Cloudflare context is valid only inside a request and a use case
  may run later, inside `after()`.
- A `deferred` holds the writes the response does not depend on. Its error channel is `never`, because there is no
  response left to fail, and the caller provides `ApplicationLayer` a second time, because the outer runtime is gone
  by then.

## Premium activation

There is no accounts table, so a succeeded payment is the entitlement
([ADR 0008](../../../../../docs/adr/0008-premium-derived-from-payment.md)), Premium is never revoked, and the paths are
deliberately asymmetric. Do not harden either property in passing.

- `activateWithPayment` (the redirect, holding the client secret) and `activateWithClaimedPayment` (holding a typed
  email) verify, each through a required parameter. Inside the shared `activateFromDonation` both guards are
  optional, so a third caller of it would skip whichever one it omits.
- An intent with neither `metadata.email` nor `receipt_email` was not created by the Donation flow and is refused.
  Deriving the email from the intent is what lets a payer who returns in another browser activate at all.
- `activateWithEmail`, the "I already donated" path, does not verify, on purpose; do not fix it in passing. Its test
  runs it against a layer providing `TursoService` alone, so a `LoggerService` creeping into its requirements fails to
  compile.
- A failed Stripe read stays a `PaymentError` (500), never a `ValidationError` (400): the checkout shows a 400's
  message to a payer whose card already cleared, which would be Stripe's own text under an answer saying nothing is
  worth retrying.

## Contact guard

- One conditional insert reserves the sender's slot, so two submissions at the same moment send one email; a read
  then an insert would let both send (`D9` in [`CODING_STANDARDS.md`](../../../../../CODING_STANDARDS.md)).
- The statement compares `created_date >= datetime(?)`, because `created_date` holds SQLite's `datetime('now')` text
  and compared as text with an ISO string it would drop every row from the previous UTC day.
- A failed render or send deletes the reserved row so the sender can try again. A Worker that dies between the
  reservation and the send holds the slot with nothing sent; holding it after the send instead would let the same
  crash send twice.
- It is keyed on the sender, not the IP: an IP limit would punish everyone behind one office NAT and let a mobile
  connection through on every reconnect. The IP limiter fits `POST /api/payment`, where the sender is anonymous and the
  cost is Stripe's.

## Webhook

- The `switch` on `event.type` is the narrowing; a cast there would let a case relabelled to another event type hand
  a `Stripe.Charge` to the payment mapper. Unknown types are logged and ignored, never refused, because Stripe sends
  types nobody subscribed to and a non-2xx puts them into retry.
- A database failure propagates, so the route answers 500 and Stripe redelivers. `MissingDonorEmailError` is logged at
  error and absorbed instead, because redelivering the same intent can never produce the email; the payer has paid
  and someone has to find them.
- Stripe redelivers out of order, so a failure event may arrive after success. The rule that keeps a succeeded row is
  `updatePaymentStatus`'s `WHERE ... AND status != 'succeeded'`, which reports whether it wrote. Neither handler reads
  before it writes: `TursoService` opens a connection per call, so a racing redelivery's read can see `processing`,
  and an absorbed read failure looks exactly like a missing row, answered 200 and never redelivered.
- `webhook.ts` re-creates a missing payment row before `handlePaymentSucceeded`, which is the backstop for a deferred
  write that did not land. Do not move it into a handler.
- `updateCharge` never fails the webhook: it only adds reporting detail. Its retrieval `tapError` sits on
  `retrieveCharge` itself, before the `flatMap`, or a failed write would also log as a failed retrieval.
