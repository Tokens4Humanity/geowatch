-- The pending contact outlives each credential. Activation still moves it to
-- subscriptions in the original single transaction. No scheduled mail for legacy rows.
ALTER TABLE signup_codes ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK(status='pending');
ALTER TABLE signup_codes ADD COLUMN requested INTEGER;
ALTER TABLE signup_codes ADD COLUMN next_send INTEGER;
ALTER TABLE signup_codes ADD COLUMN link_proof TEXT;
ALTER TABLE signup_codes ADD COLUMN link_expires INTEGER;
ALTER TABLE signup_codes ADD COLUMN delivery TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE signup_codes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
UPDATE signup_codes SET requested=expires-600 WHERE requested IS NULL;
CREATE INDEX IF NOT EXISTS pending_send ON signup_codes(next_send) WHERE next_send IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS confirmation_link ON signup_codes(link_proof) WHERE link_proof IS NOT NULL;
CREATE VIEW IF NOT EXISTS email_contacts AS
 SELECT id,contact,country,status,requested AS changed,delivery FROM signup_codes
 UNION ALL SELECT id,contact,country,'active',confirmed,'verified' FROM subscriptions;
