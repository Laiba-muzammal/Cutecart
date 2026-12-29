-- Rollback migration 006: Restore the original payment uniqueness rule.

DROP INDEX IF EXISTS uq_payments_one_live_per_order;

CREATE UNIQUE INDEX uq_payments_one_live_per_order
  ON payments (order_id)
  WHERE status IN ('pending', 'authorized', 'completed');