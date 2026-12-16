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
  UNIQUE (user_id, idempotency_key)
);

-- one row per ticket, booking_id is set once it is booked
CREATE TABLE IF NOT EXISTS tickets (
  id         BIGSERIAL PRIMARY KEY,
  tier       TEXT NOT NULL REFERENCES tiers(code),
  booking_id UUID REFERENCES bookings(id)
);
CREATE INDEX IF NOT EXISTS tickets_available_idx ON tickets (tier, id) WHERE booking_id IS NULL;

-- customer details (added with ALTER so existing databases get them too)
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_name TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS email         TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS phone         TEXT;  -- e.g. +14155552671
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS country       CHAR(2); -- country code, e.g. NP
CREATE INDEX IF NOT EXISTS bookings_email_idx ON bookings (lower(email));
