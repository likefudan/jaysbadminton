-- One's own colour for a group, picked in Rally's 我的 (Ke Li 2026-12-26): an id from
-- src/shared/groupColors.ts. NULL until someone picks: their groups then take the colours in turn,
-- in the order they joined them. It goes with the membership, so it is gone when they leave the group.
ALTER TABLE memberships ADD COLUMN color TEXT;
