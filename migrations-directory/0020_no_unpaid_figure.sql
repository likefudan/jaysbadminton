-- A group no longer tells the website how many of its bills are unpaid (Ke Li 2026-12-25: collect as
-- little as possible). Takes the number out of what was already kept, also of a stopped group, whose
-- figures are not sent again.
UPDATE groups SET figures = json_remove(figures, '$.unpaid') WHERE figures IS NOT NULL;
