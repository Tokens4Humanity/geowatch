// Future queue consumer only. The public website has no send route or email binding.
// Call only after subscription, location, consent and duplicate checks.
export async function deliverAlert(env, message) {
  if (env.EMAIL_ENABLED !== "true" || !env.EMAIL?.send) return "disabled";
  const { to, subject, text, expires } = message;
  if (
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
  if (expires <= Date.now()) return "expired";
  // A single atomic D1 reservation per recipient. Even an ambiguous send
  // failure consumes its slot, since the provider might already have accepted it.
  const slot = await env.DB.prepare(
    "UPDATE email_budget SET reserved=reserved+1 WHERE id=1 AND starts<=unixepoch() AND ends>unixepoch()+60 AND reserved<allowance RETURNING reserved",
  )
    .bind()
    .first();
  if (!slot) return "no-budget";
  if (expires <= Date.now()) return "expired";
  await env.EMAIL.send({
    from: "alerts@geowatch.tokens4humanity.com",
    to,
    subject,
    text,
  });
  return "accepted";
}
