CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  interval_s INTEGER NOT NULL CHECK(interval_s >= 60),
  max_age_s INTEGER NOT NULL CHECK(max_age_s >= interval_s),
  enabled INTEGER NOT NULL DEFAULT 1,
  due INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  started INTEGER,
  last_ok INTEGER,
  failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  records INTEGER,
  partial INTEGER NOT NULL DEFAULT 0,
  object_key TEXT
);
CREATE INDEX IF NOT EXISTS due_sources ON sources(enabled,due);
INSERT OR IGNORE INTO sources(id,interval_s,max_age_s) VALUES
 ('alert',120,360),('usalert',120,360),('river',300,1800),
 ('usriver',300,1800),('usrivermore',300,1800),
 ('fire',900,3600),('usfire',600,1800),
 ('sp',300,900),('ce',300,900),('rj',300,900),('copel',300,900),
 ('cpfl',300,900),('uspower',300,900);
