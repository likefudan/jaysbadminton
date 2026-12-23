-- Which groups' notices a chat with the website's shared Telegram bot gets, so that what is written
-- there can be handed to those groups. Whether the chat is still connected is the group's to know.
CREATE TABLE telegram_chats (
  chat_id      TEXT NOT NULL,
  group_id     TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  PRIMARY KEY (chat_id, group_id)
);
