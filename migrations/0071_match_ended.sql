-- How a 比赛 match ended when it wasn't played to the end (Ke Li 2026-12-30): wo, the losing side didn't
-- come (没来; games is '[]'); ret, it stopped on the way (中途退赛; games as far as they got). NULL: played.
ALTER TABLE t_matches ADD COLUMN ended TEXT;
