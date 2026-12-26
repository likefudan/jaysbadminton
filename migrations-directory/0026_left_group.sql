-- 退群 (Ke Li 2026-12-26): someone who left a group stays listed with it until the group has let go
-- of them, so that what they still owe there shows under their account. 1: they left.
ALTER TABLE memberships ADD COLUMN has_left INTEGER NOT NULL DEFAULT 0;
