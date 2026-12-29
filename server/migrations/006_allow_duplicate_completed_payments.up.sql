-- Migration 006: Allow duplicate captured payments to be recorded for auto-refund.
-- Keep only pending and authorized payments unique per order.

DROP INDEX IF EXISTS uq_payments_one_live_per_order;

CREATE UNIQUE INDEX uq_payments_one_live_per_order
  ON payments (order_id)
  WHERE status IN ('pending', 'authorized');