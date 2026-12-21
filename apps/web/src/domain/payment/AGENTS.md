# apps/web/src/domain/payment

- A payment row with status `succeeded` is Premium; there is no accounts table
  ([ADR 0008](../../../../../docs/adr/0008-premium-derived-from-payment.md)). The domain names no Stripe type
  ([ADR 0023](../../../../../docs/adr/0023-the-payment-domain-is-types.md)).
- `isPaymentIntentId` accepts `pi_` and an alphanumeric tail with no underscore, which is what keeps a client secret
  (`pi_…_secret_…`, which starts with the id it belongs to) from passing for an id.
- Only an id the payer's browser named is branded. What Stripe or a table supplies stays a `string`: a brand there
  would need a check with no honest failure (Stripe does not send a malformed id), or would refuse a row an older
  deploy wrote.
- Stripe's enums are open: Stripe adds members on an API version already pinned. So an event carries
  `ReportedPaymentStatus`, the widened union, and a status this product never modelled reaches the database as sent
  instead of failing a webhook Stripe then retries forever. The contract suite compares `PAYMENT_STATUSES` with the
  installed SDK's union.
- `PaymentData.status` stays `string`, because the column it is read from holds whatever an older deploy or a manual
  fix wrote. Every consumer only asks whether it equals `PAYMENT_SUCCEEDED`.
- The SQL in the payments repository spells `'succeeded'` itself, because interpolating a constant into a query would
  read as injection; the contract suite ties each of those comparisons to `PAYMENT_SUCCEEDED`.
