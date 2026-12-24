export const sender = "alerts@tokens4humanity.com";
const reserve = { day: 150, month: 2250 };
export const edgeCap = {
  fire: 25,
  day: 200 - reserve.day,
  month: 3000 - reserve.month,
};
const unreserved =
  "NOT (delivery_id GLOB 'code-*' OR delivery_id GLOB 'link-*' OR delivery_id GLOB '*-tornado-*')";
const primary = `INSERT INTO email_attempts(delivery_id,created,cloudflare_at)
  SELECT ?,unixepoch(),CASE WHEN reserved < allowance AND
    (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400)<200
    THEN unixepoch() END
  FROM email_budget WHERE id=1 AND allowance>0 AND starts<=unixepoch()
    AND ends>unixepoch()+60
  ON CONFLICT(delivery_id) DO NOTHING RETURNING cloudflare_at`;
// Production has no automatic overflow. Both kinds of message share these limits.
// An alert additionally claims its cooldown and checks consent in this same statement.
const rolling = `INSERT INTO email_attempts(delivery_id,created,cloudflare_at)
  SELECT ?,unixepoch(),unixepoch()
  WHERE (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400)<200
    AND (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-2678400)<3000
    AND (? IS NULL OR EXISTS (SELECT 1 FROM subscriptions WHERE id=?
      AND EXISTS (SELECT 1 FROM json_each(settings,'$.topics') WHERE value=?)))
    AND (? IS NULL OR (EXISTS (SELECT 1 FROM signup_codes WHERE id=?)
      AND (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400
        AND (delivery_id GLOB 'code-*' OR delivery_id GLOB 'link-*')) < 60))
    AND NOT EXISTS (SELECT 1 FROM email_attempts WHERE delivery_id GLOB ? AND created>unixepoch()-?)
    AND (? IS NULL OR (
      NOT EXISTS (SELECT 1 FROM email_attempts WHERE delivery_id>=? AND delivery_id<?||'~'
        AND created>unixepoch()-21600)
      AND NOT EXISTS (SELECT 1 FROM email_attempts WHERE delivery_id>=? AND delivery_id<?||'~'
        AND created>unixepoch()-540)
      AND (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400
        AND delivery_id GLOB '*-fire-edge-'||?||'*')<${edgeCap.fire}
      AND (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400
        AND ${unreserved})<${edgeCap.day}
      AND (SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-2678400
        AND ${unreserved})<${edgeCap.month}))
  ON CONFLICT(delivery_id) DO NOTHING RETURNING cloudflare_at`;
const backup = `UPDATE email_attempts SET resend_at=unixepoch()
  WHERE delivery_id=? AND resend_at IS NULL AND EXISTS (
    SELECT 1 FROM resend_budget WHERE id=1 AND starts<=unixepoch()
    AND ends>unixepoch()+60 AND reserved<allowance)
    AND (SELECT count(*) FROM email_attempts WHERE resend_at>unixepoch()-86400)<100
    AND (SELECT count(*) FROM email_attempts WHERE resend_at>unixepoch()-2678400)<3000
  RETURNING resend_at`;

export async function deliverAlert(env, message, request = fetch) {
  if (env.EMAIL_ENABLED !== "true" || !env.EMAIL?.send) return "disabled";
  const { deliveryId, to, subject, text, expires } = message;
  if (
    typeof deliveryId !== "string" ||
    !/^[a-zA-Z0-9_-]{16,96}$/.test(deliveryId) ||
    typeof to !== "string" ||
    !/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(to) ||
    typeof subject !== "string" ||
    /[\r\n]/.test(subject) ||
    !subject ||
    typeof text !== "string" ||
    !text ||
    !Number.isSafeInteger(expires)
  )
    throw Error("Invalid alert");
  const now = Date.now();
  if (expires <= now) return "expired";
  if (expires - now > 31 * 86400000) throw Error("Invalid alert lifetime");
  // Trigger and claim run in the same statement. Charge even uncertain attempts.
  const auto = env.EMAIL_ROLLING === "true";
  const { subscription = null, cooldown = 0, prefix = "" } = message;
  const edges = subscription + "-fire-edge-",
    fire = message.fire ?? null;
  const slot = auto
    ? await env.DB.prepare(rolling)
        .bind(
          deliveryId,
          subscription,
          subscription,
          message.topic ?? null,
          message.pending ?? null,
          message.pending ?? null,
          prefix ? prefix + "*" : "!",
          cooldown,
          fire,
          edges + fire,
          edges + fire,
          edges,
          edges,
          fire,
        )
        .first()
    : await env.DB.prepare(primary).bind(deliveryId).first();
  if (!slot)
    return (await env.DB.prepare(
      "SELECT 1 FROM email_attempts WHERE delivery_id=?",
    )
      .bind(deliveryId)
      .first())
      ? "duplicate"
      : auto
        ? "quota"
        : "no-budget";
  const payload = { to, subject, text };
  if (message.html) payload.html = message.html;
  if (message.unsubscribe)
    payload.headers = {
      "List-Unsubscribe": "<" + message.unsubscribe + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    };
  if (slot.cloudflare_at != null) {
    if (expires <= Date.now()) return "expired";
    try {
      await env.EMAIL.send({
        ...payload,
        from: { email: sender, name: "Geowatch" },
      });
      return "accepted";
    } catch (error) {
      // Only a definitive daily-quota rejection is eligible for failover.
      if (error?.code !== "E_DAILY_LIMIT_EXCEEDED") throw error;
    }
  }
  if (auto || env.RESEND_ENABLED !== "true" || !env.RESEND_API_KEY)
    return "quota";
  if (!(await env.DB.prepare(backup).bind(deliveryId).first())) return "quota";
  if (expires <= Date.now()) return "expired";
  const response = await request("https://api.resend.com/emails", {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": "geowatch/" + deliveryId,
    },
    body: JSON.stringify({ ...payload, from: "Geowatch <" + sender + ">" }),
  });
  if (!response.ok)
    throw Error("Resend rejected delivery (" + response.status + ")");
  if (!(await response.json())?.id)
    throw Error("Unknown Resend delivery status");
  return "accepted-backup";
}
