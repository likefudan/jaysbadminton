-- Chats that leave a group's own Telegram bot for the website's, which all groups share (Ke Li
-- 2026-12-29). A row is a chat that was asked to move, or that connected at the shared bot while the
-- group still had its own; `moved_at` says it pressed Start there, so the shared bot can write to it.
-- Without one, the chat hears from the group's own bot while that still runs, and from nobody after.
CREATE TABLE IF NOT EXISTS telegram_moves (
  chat_id   TEXT PRIMARY KEY,
  asked_at  TEXT,
  failed    INTEGER NOT NULL DEFAULT 0,  -- the last message asking it to move did not arrive
  moved_at  TEXT
);
