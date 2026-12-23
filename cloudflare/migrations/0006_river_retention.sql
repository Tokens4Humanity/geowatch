-- Only the map may reuse delayed gauge snapshots. Notification freshness
-- and per-station measurement limits are enforced separately in notify.mjs.
UPDATE sources SET max_age_s=86400 WHERE id IN ('river','usriver','usrivermore');
