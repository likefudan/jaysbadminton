-- Keeps less (Ke Li 2026-12-25: collect as little as possible).
-- The message of an application to join is for deciding on it; nothing reads it afterwards.
UPDATE members SET application_message = NULL WHERE status != 'pending' AND application_message IS NOT NULL;
-- 身份 and 微信号 were asked for by the first form and by none since. Where the 微信号 was all the list
-- had to show for someone, it becomes their 昵称.
UPDATE members SET wechat_nickname = wechat_account
  WHERE TRIM(COALESCE(wechat_nickname, '')) = '' AND TRIM(COALESCE(wechat_account, '')) != '';
UPDATE members SET applicant_name = NULL, wechat_account = NULL
  WHERE applicant_name IS NOT NULL OR wechat_account IS NOT NULL;
-- The text of Venmo's emails was kept by the first versions; what was read out of it is in the other columns.
UPDATE inbound_payments SET raw_text = NULL WHERE raw_text IS NOT NULL;
