# Returns & Refunds Specification (T6.5)

- **Eligibility:** Only the owning customer can request a return for a `delivered` order with a `completed` payment (`FOR UPDATE` lock on the order + remaining refundable cents check + duplicate open request deduplication).
- **Approval & Idempotency:** Store staff (`seller`, `staff`, `platform_admin`) approve or reject `requested` returns; gateway refunds call `gateway.refund(..., { idempotencyKey: 'refund_<id>' })` so retries never double-refund, while COD refunds record completion without calling a gateway.
- **Completion:** Full refund transitions payment → `refunded`, order → `returned`, delivered shipment → `returned`, and emits `refund.completed`.
