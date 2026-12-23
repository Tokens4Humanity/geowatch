-- No row by default. An operator must allocate part of the shared allowance
-- for a specific billing cycle. No automatic replenishment or recipient data.
CREATE TABLE IF NOT EXISTS email_budget (
  id INTEGER PRIMARY KEY CHECK(id=1),
  starts INTEGER NOT NULL,
  ends INTEGER NOT NULL CHECK(ends>starts AND ends-starts<=32*86400),
  allowance INTEGER NOT NULL DEFAULT 0 CHECK(allowance BETWEEN 0 AND 3000),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved BETWEEN 0 AND allowance)
) STRICT;
