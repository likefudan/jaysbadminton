-- 比赛 (Ke Li 2026-12-30): an event may be a competition of one kind (男单 … 混双). Nobody's gender is
-- stored: the kind only says, in one line on the pages, who may enter.
ALTER TABLE events ADD COLUMN kind TEXT;      -- NULL: an ordinary event. MS, WS, MD, WD, XD
ALTER TABLE events ADD COLUMN scoring TEXT;   -- 1x21, 1x15, 3x21, 3x15
ALTER TABLE events ADD COLUMN format TEXT;    -- rr (循环赛); set at the draw
ALTER TABLE events ADD COLUMN drawn_at TEXT;  -- when 随机抽签 last ran; NULL before it

-- Doubles before the draw: two members who signed up as partners. Each member is in one pair at most.
-- A pair counts only while both are on the event's list. Rows go with their event and their members.
CREATE TABLE IF NOT EXISTS t_pairs (
  event_id   INTEGER NOT NULL REFERENCES events (id),
  a          TEXT NOT NULL REFERENCES members (id),
  b          TEXT NOT NULL REFERENCES members (id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (event_id, a),
  UNIQUE (event_id, b)
);

-- The sides as the draw fixed them. A player is a member (p_name NULL) or a friend under a member
-- (p_name their name as the list shows it, p_member the member who brought them and answers for them).
CREATE TABLE IF NOT EXISTS t_sides (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id  INTEGER NOT NULL REFERENCES events (id),
  pos       INTEGER NOT NULL,             -- its place in the draw, from 0
  grp       INTEGER NOT NULL DEFAULT 0,   -- its group, from 0; everyone is in 0 when there are none
  p1_member TEXT NOT NULL REFERENCES members (id),
  p1_name   TEXT,
  p2_member TEXT REFERENCES members (id), -- NULL in singles
  p2_name   TEXT
);
CREATE INDEX IF NOT EXISTS t_sides_event ON t_sides (event_id);

-- The matches the draw made. games: JSON [[a, b], ...] once someone recorded it. by_side: which side
-- recorded it (0 = a, 1 = b), NULL when whoever runs the event did. It counts once confirmed_at is set:
-- by a member of the other side, or at once when whoever runs the event recorded it.
CREATE TABLE IF NOT EXISTS t_matches (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     INTEGER NOT NULL REFERENCES events (id),
  stage        TEXT NOT NULL DEFAULT 'g', -- g: a group or the round robin; ko: knockout; co: consolation
  round        INTEGER NOT NULL,          -- from 0, within its stage
  pos          INTEGER NOT NULL,          -- its place in the round, from 0
  a            INTEGER REFERENCES t_sides (id), -- NULL in a knockout: who meets follows from earlier results
  b            INTEGER REFERENCES t_sides (id),
  games        TEXT,
  winner       INTEGER,                   -- 0 = a, 1 = b
  by_member    TEXT REFERENCES members (id),
  by_side      INTEGER,
  confirmed_at TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS t_matches_event ON t_matches (event_id);
