-- Migration 005 (UP): Payments idempotency & webhook RLS helpers (M6 Requests R1, R2, R3)

-- ============================================================================
-- R1: One live payment per order (prevents concurrent double-click double charges)
-- Allows retry after a payment reaches 'failed' or 'refunded'.
-- ============================================================================

CREATE UNIQUE INDEX uq_payments_one_live_per_order
  ON payments (order_id)
  WHERE status IN ('pending', 'authorized', 'completed');

-- ============================================================================
-- R2: Webhook lookup under RLS (SECURITY DEFINER, strictly scoped)
-- Gateways call webhooks without a logged-in user session. This function returns
-- ONLY (id, tenant_id, store_id) for an exact (provider, provider_payment_id)
-- match so M6 can enter withTenantContext(...) safely.
-- Saves & restores app.current_role so it works under FORCE ROW LEVEL SECURITY
-- on both superuser and non-superuser managed PostgreSQL without leaking context.
-- ============================================================================

CREATE OR REPLACE FUNCTION lookup_payment_for_webhook(
  p_provider TEXT,
  p_provider_payment_id TEXT
)
RETURNS TABLE (
  id UUID,
  tenant_id UUID,
  store_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prev_role TEXT;
BEGIN
  IF p_provider IS NULL OR p_provider_payment_id IS NULL THEN
    RETURN;
  END IF;

  v_prev_role := current_setting('app.current_role', true);
  PERFORM set_config('app.current_role', 'platform_admin', true);

  BEGIN
    RETURN QUERY
      SELECT p.id, p.tenant_id, p.store_id
      FROM public.payments p
      WHERE p.provider = p_provider
        AND p.provider_payment_id = p_provider_payment_id
      LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.current_role', COALESCE(v_prev_role, ''), true);
    RAISE;
  END;

  PERFORM set_config('app.current_role', COALESCE(v_prev_role, ''), true);
END;
$$;

REVOKE ALL ON FUNCTION lookup_payment_for_webhook(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lookup_payment_for_webhook(TEXT, TEXT) TO cutecart_app;

-- ============================================================================
-- R3: Processed webhook events deduplication table (append-only for cutecart_app)
-- Supports multiple lifecycle webhook events per payment (authorized -> completed
-- -> refunded) while deduplicating gateway retries on (provider, event_id).
-- Keeps payments.webhook_event_id untouched for backwards compatibility.
-- ============================================================================

CREATE TABLE payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (LENGTH(TRIM(provider)) >= 1),
  event_id TEXT NOT NULL CHECK (LENGTH(TRIM(event_id)) >= 1),
  payment_id UUID REFERENCES payments(id) ON DELETE SET NULL,
  event_type TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_payment_webhook_events_provider_event UNIQUE (provider, event_id)
);

CREATE INDEX idx_payment_webhook_events_payment_id
  ON payment_webhook_events (payment_id)
  WHERE payment_id IS NOT NULL;

REVOKE ALL ON payment_webhook_events FROM cutecart_app, cutecart_readonly;
GRANT SELECT, INSERT ON payment_webhook_events TO cutecart_app;
GRANT SELECT ON payment_webhook_events TO cutecart_readonly;
