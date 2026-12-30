-- Addresses OpenStreetMap didn't have wait a month before they are tried again; the Census Bureau, asked from
-- now on as well, may have them (venueMap.ts).
UPDATE venue_maps SET next_at = '2026-12-30T00:00:00.000Z' WHERE svg IS NULL;
