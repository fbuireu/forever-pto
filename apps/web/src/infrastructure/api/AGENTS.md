# apps/web/src/infrastructure/api

## Adding a failure mode

1. Declare the tagged error in `src/infrastructure/errors.ts` and add it to the use case's error channel.
2. Add the tag to `TaggedFailure` and its row to `FAILURE_RESPONSES` in `errors.ts`. The union is the one manual
   step: a tag left out of it still reaches the operation's `catchAll`, and `describeFailure` answers 500, silently.
3. Add an `ApiError` code only if a client branches on it; otherwise reuse `INTERNAL_ERROR`.
4. A user-visible code needs a message key in every bundle, in the namespace of the component that shows it.

## Gotchas

- `resolveClientIp` reads `cf-connecting-ip`, then `x-forwarded-for`, then `x-real-ip`. The order is a security
  decision: behind Cloudflare only the first is set by the edge, and the rest arrive from the client.
- The Premium activation operation runs the rate limit before the program, for both transports that grant Premium.
  The `POST` of `check-session` grants Premium from an email address, so it is the endpoint an attacker would
  enumerate against.
- Its outcome stays a flat union rather than `ApiOutcome<BODY>`, because the session `token` must go into a
  `Set-Cookie` and must not reach the JSON body.
- `failureContext` leaves `cause` out (Effect makes it non-enumerable), which keeps a raw SDK error object out of the
  log.
- A `WebhookConfigurationError` answers 400 `WEBHOOK_MISCONFIGURED`, not 500. Stripe retries any non-2xx, but repeated
  failures make it disable the endpoint and mail the account, which is right for a permanent misconfiguration; a 2xx
  would claim success for an event nothing verified.
- `WebhookConfigurationError` adds no members to `WebhookError`, so TypeScript computes the guard's negative branch
  as `never`, and the handler reads `isSignatureError` before the guard. Moving it after breaks the build.
- A JSON body is parsed inside the program through `parseJsonBody`, because a `request.json()` rejection raised before
  the program starts escapes every failure map and becomes a bare 500 with no code.
- `ApiError` values are codes, translated at the edge by `resolveApiErrorMessage`, which shows prose as it came because
  Stripe has already localised its own. The default server-side schemas carry codes too, so a request that reaches the
  server unvalidated gets a code back and the client shows it raw.
- `noStore` answers on every branch of `check-session`, `payment`, `contact` and `health`: they set the premium cookie,
  carry a client secret or report one sender's outcome, so a cached copy would hand it to someone else.
