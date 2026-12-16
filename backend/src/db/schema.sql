CREATE TABLE IF NOT EXISTS tiers (
  code        TEXT PRIMARY KEY,           -- VIP | FRONT_ROW | GA
  name        TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0)
);

CREATE TABLE IF NOT EXISTS bookings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  total_cents     INTEGER NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Idempotency: a retried request with the same key can never create a second booking.
  UNIQUE (user_id, idempotency_key)
);

-- One row per physical ticket. Double-booking is prevented by row locks
-- (FOR UPDATE SKIP LOCKED) in the booking transaction, and backed by the
-- CHECK below so a ticket can never be "booked" without an owning booking.
CREATE TABLE IF NOT EXISTS tickets (
  id         BIGSERIAL PRIMARY KEY,
  tier       TEXT NOT NULL REFERENCES tiers(code),
  booking_id UUID REFERENCES bookings(id)
);
CREATE INDEX IF NOT EXISTS tickets_available_idx ON tickets (tier, id) WHERE booking_id IS NULL;
