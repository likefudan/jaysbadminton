-- 比赛报名费 (Ke Li 2026-12-30: 事先定价): what each player on a competition's list pays, set when it is
-- made. NULL for an ordinary event, whose fees are entered after it.
ALTER TABLE events ADD COLUMN entry_fee_cents INTEGER;
