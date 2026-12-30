-- The maps are drawn anew in their new look, the town around the venue (venueMap.ts); a new address for each, as
-- phones keep the old picture.
UPDATE venue_maps SET id = lower(hex(randomblob(16))), svg = NULL, tries = 0, next_at = '2026-12-30T00:00:00.000Z';
