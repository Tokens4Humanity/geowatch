-- Postal lookups contain public geographic data only.
CREATE TABLE IF NOT EXISTS postal_regions (
 country TEXT NOT NULL, postal TEXT NOT NULL, region TEXT NOT NULL, checked INTEGER NOT NULL,
 PRIMARY KEY(country, postal)
) STRICT;
CREATE INDEX IF NOT EXISTS postal_age ON postal_regions(checked);

CREATE TABLE IF NOT EXISTS signup_limits (
 scope TEXT NOT NULL, created INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS signup_scope ON signup_limits(scope,created);
CREATE INDEX IF NOT EXISTS signup_age ON signup_limits(created);

-- A contact is a keyed digest of the normalized address. The mailbox is sealed.
CREATE TABLE IF NOT EXISTS signup_codes (
 id TEXT PRIMARY KEY NOT NULL, contact TEXT NOT NULL, mailbox TEXT NOT NULL,
 country TEXT NOT NULL, settings TEXT NOT NULL, proof TEXT NOT NULL,
 expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
 verified INTEGER NOT NULL DEFAULT 0, removal TEXT NOT NULL UNIQUE
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS signup_single ON signup_codes(contact,country);
CREATE INDEX IF NOT EXISTS signup_age_code ON signup_codes(expires);

CREATE TABLE IF NOT EXISTS subscriptions (
 id TEXT PRIMARY KEY NOT NULL, contact TEXT NOT NULL, mailbox TEXT NOT NULL,
 country TEXT NOT NULL CHECK(country IN ('BR','US')), settings TEXT NOT NULL,
 confirmed INTEGER NOT NULL, removal TEXT NOT NULL UNIQUE,
 UNIQUE(contact,country)
) STRICT;
CREATE INDEX IF NOT EXISTS subscription_country ON subscriptions(country,id);

CREATE TRIGGER IF NOT EXISTS activate_subscription AFTER UPDATE OF verified ON signup_codes
WHEN NEW.verified=1 AND OLD.verified=0 BEGIN
 INSERT INTO subscriptions(id,contact,mailbox,country,settings,confirmed,removal)
 VALUES(NEW.id,NEW.contact,NEW.mailbox,NEW.country,NEW.settings,unixepoch(),NEW.removal)
 ON CONFLICT(contact,country) DO UPDATE SET id=excluded.id,mailbox=excluded.mailbox,
 settings=excluded.settings,confirmed=excluded.confirmed,removal=excluded.removal;
 DELETE FROM signup_codes WHERE id=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS stop_subscription AFTER DELETE ON subscriptions BEGIN
 DELETE FROM signup_codes WHERE contact=OLD.contact AND country=OLD.country;
END;
