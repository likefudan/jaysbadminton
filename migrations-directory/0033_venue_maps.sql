-- The street map behind the large card on 今天 (Ke Li 2026-12-30): drawn once for a street address from
-- OpenStreetMap and then the same picture for everyone and every group that plays there. Of the address
-- only, never whose event it is. Gone when no event has named the address for half a year (tidy.ts).
CREATE TABLE venue_maps (
  address      TEXT PRIMARY KEY,
  id           TEXT NOT NULL UNIQUE,
  svg          TEXT,
  -- How many times drawing it has failed, and when it is next tried.
  tries        INTEGER NOT NULL DEFAULT 0,
  next_at      TEXT NOT NULL,
  -- The last day someone's events had the address, give or take a week.
  asked_on     TEXT NOT NULL
);
CREATE INDEX venue_maps_waiting ON venue_maps (next_at) WHERE svg IS NULL;
