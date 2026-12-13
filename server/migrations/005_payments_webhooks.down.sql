-- Migration 005 (DOWN): Roll back payments idempotency index, webhook lookup function & events table

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cutecart_app') THEN
    REVOKE ALL ON TABLE payment_webhook_events FROM cutecart_app;
    REVOKE ALL ON FUNCTION lookup_payment_for_webhook(TEXT, TEXT) FROM cutecart_app;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cutecart_readonly') THEN
    REVOKE ALL ON TABLE payment_webhook_events FROM cutecart_readonly;
  END IF;
END
$$;

DROP INDEX IF EXISTS idx_payment_webhook_events_payment_id;
DROP TABLE IF EXISTS payment_webhook_events;
DROP FUNCTION IF EXISTS lookup_payment_for_webhook(TEXT, TEXT);
DROP INDEX IF EXISTS uq_payments_one_live_per_order;
