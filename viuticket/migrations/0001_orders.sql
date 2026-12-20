CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL,
  event_id INTEGER NOT NULL,
  items TEXT NOT NULL CHECK (json_valid(items)),
  total_cents INTEGER NOT NULL CHECK (total_cents > 0),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_owner ON orders (owner, created_at DESC);
CREATE TABLE IF NOT EXISTS seat_holds (
  event_id INTEGER NOT NULL,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 239),
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, seat)
);
CREATE INDEX IF NOT EXISTS holds_expiration ON seat_holds(expires_at);
