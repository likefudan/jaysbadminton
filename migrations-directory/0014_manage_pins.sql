-- 管理 PIN (Ke Li 2026-12-24): the 超级管理员 and each 网站管理员 confirm what is dangerous in 管理
-- (stopping a group, naming someone, 全站设置) with six digits of their own, set and set anew with a
-- code sent to their address. Being signed in is not enough for those.
CREATE TABLE manage_pins (
  email        TEXT NOT NULL PRIMARY KEY,  -- the Google address the role goes by
  pin_hash     TEXT,                       -- none until one is set
  failures     INTEGER NOT NULL DEFAULT 0, -- wrong PINs in a row
  locked_until TEXT,                       -- no more tries until then
  code_hash    TEXT,                       -- the code sent by email, good once
  code_until   TEXT,
  code_tries   INTEGER NOT NULL DEFAULT 0,
  code_sent    TEXT                        -- when the last code went out: a new one at most once a minute
);

-- Which sign-in gave the PIN, and until when it need not be asked again: a quarter of an hour, on that
-- browser only.
CREATE TABLE manage_confirmed (
  session TEXT NOT NULL PRIMARY KEY,       -- the sign-in's own hash (member_sessions.id_hash)
  email   TEXT NOT NULL,
  until   TEXT NOT NULL
);
