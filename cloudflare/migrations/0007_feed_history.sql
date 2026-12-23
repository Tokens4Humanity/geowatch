-- A fixed ring of 48 half-hour slots per source. Slots are overwritten a day
-- later, so the table stays bounded without a cleanup job.
CREATE TABLE IF NOT EXISTS feed_history (
  source TEXT NOT NULL,
  slot INTEGER NOT NULL CHECK(slot >= 0 AND slot < 48),
  at INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (source, slot)
) WITHOUT ROWID;
