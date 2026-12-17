-- Additive compatibility only. Development validation does not authorize production application.
-- POST /admin/cinemas accepts city: retain the supplied value instead of discarding it.
ALTER TABLE cinema.cum_rap ADD COLUMN IF NOT EXISTS thanh_pho TEXT;
-- POST /bookings/:id/payments requires Idempotency-Key across payment state transitions.
-- Nullable preserves compatibility with existing functions and historical payment rows.
ALTER TABLE cinema.thanh_toan ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_api_intent
    ON cinema.thanh_toan(id_don_hang,idempotency_key)
    WHERE idempotency_key IS NOT NULL;
