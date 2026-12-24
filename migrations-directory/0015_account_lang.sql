-- The language someone last used the website in ("zh-CN", "zh-TW", "en"), so that what the website
-- emails them (an application's result, a stopped group, a code) is written in it. NULL until known:
-- those get Simplified Chinese, as everyone did before.
ALTER TABLE accounts ADD COLUMN lang TEXT;
