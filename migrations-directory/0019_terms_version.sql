-- 群主条款 (Ke Li 2026-12-25): which version of them an application agreed to, by its date. NULL on an
-- application from before they were written, which agreed to the four 群主须知 alone.
ALTER TABLE applications ADD COLUMN terms_version TEXT;
