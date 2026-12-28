-- Nobody picks a colour of their own for a group any more: a group's colour is its tag's, which its
-- Owner sets (0028). What people had picked is forgotten (Ke Li 2026-12-28). The column stays, empty:
-- a release from before reads it, and an empty one is "never picked" to it.
UPDATE memberships SET color = NULL WHERE color IS NOT NULL;
