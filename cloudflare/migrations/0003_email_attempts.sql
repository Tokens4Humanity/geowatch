-- One opaque ID per recipient and event. No email address or message body.
CREATE TABLE IF NOT EXISTS email_attempts (
  delivery_id TEXT PRIMARY KEY NOT NULL,
  created INTEGER NOT NULL,
  cloudflare_at INTEGER,
  resend_at INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS email_cf_day ON email_attempts(cloudflare_at);
CREATE INDEX IF NOT EXISTS email_resend_day ON email_attempts(resend_at);
CREATE INDEX IF NOT EXISTS email_expiry ON email_attempts(created);

-- A separate explicit time window for the secondary account. Empty by default.
CREATE TABLE IF NOT EXISTS resend_budget (
  id INTEGER PRIMARY KEY CHECK(id=1),
  starts INTEGER NOT NULL,
  ends INTEGER NOT NULL CHECK(ends>starts AND ends-starts<=31*86400),
  allowance INTEGER NOT NULL DEFAULT 0 CHECK(allowance BETWEEN 0 AND 3000),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved BETWEEN 0 AND allowance)
) STRICT;

CREATE TRIGGER IF NOT EXISTS email_charge_primary AFTER INSERT ON email_attempts
WHEN NEW.cloudflare_at IS NOT NULL BEGIN
  UPDATE email_budget SET reserved=reserved+1 WHERE id=1;
END;
CREATE TRIGGER IF NOT EXISTS email_charge_resend AFTER UPDATE OF resend_at ON email_attempts
WHEN OLD.resend_at IS NULL AND NEW.resend_at IS NOT NULL BEGIN
  UPDATE resend_budget SET reserved=reserved+1 WHERE id=1;
END;
