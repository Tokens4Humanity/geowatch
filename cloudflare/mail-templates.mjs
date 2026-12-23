const home = "https://geowatch.tokens4humanity.com/";
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// Use the same content and destinations for both MIME parts. Only the plain
// text fallback needs literal URLs. No external images, trackers or scripts.
function render({
  en,
  subject,
  title,
  lead,
  code,
  body,
  action,
  url,
  footer,
  stop,
  removal,
}) {
  const cancel = home + "#stop/" + removal;
  const text = [
    title,
    lead,
    code,
    body,
    action + "\n" + url,
    footer,
    stop + "\n" + cancel,
  ]
    .filter(Boolean)
    .join("\n\n");
  const html = `<!doctype html>
<html lang="${en ? "en" : "pt-BR"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#f5f7fa">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f7fa">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:500px;border:1px solid #e2e7ee;border-radius:16px">
<tr><td align="left" style="padding:28px 24px;font:16px/24px Arial,Helvetica,sans-serif;color:#37465b;overflow-wrap:anywhere">
  <div style="font-size:21px;font-weight:bold;letter-spacing:-0.8px;color:#101a30">Geowatch<span style="color:#ff561e">.</span></div>
  <h1 style="margin:26px 0 12px;color:#101a30;font-size:24px;line-height:30px;letter-spacing:-0.5px">${escape(title)}</h1>
  <p style="margin:0 0 16px">${escape(lead)}</p>
  ${code ? `<div dir="ltr" style="margin:0 0 20px;padding:12px 0 12px 9px;border-radius:10px;background:#f0f4fa;color:#101a30;text-align:center;font:bold 36px/44px 'Courier New',monospace;letter-spacing:9px">${escape(code)}</div>` : ""}
  <p style="margin:0 0 20px">${escape(body)}</p>
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td align="center" bgcolor="#142440" style="border-radius:9px;mso-padding-alt:13px 22px">
      <a href="${escape(url)}" style="display:inline-block;padding:13px 22px;font:bold 16px/22px Arial,Helvetica,sans-serif;text-decoration:none;color:#ffffff">${escape(action)}</a>
    </td>
  </tr></table>
  <p style="margin:26px 0 0;border-top:1px solid #e2e7ee;padding-top:18px;font-size:14px;line-height:21px;color:#55657b">${escape(footer)}
    <a href="${escape(cancel)}" style="color:#344d70;text-decoration:underline">${escape(stop)}</a>
  </p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return {
    subject,
    text,
    html,
    unsubscribe: home + "api/signup/stop/" + removal,
  };
}

export function verificationEmail(row, token, code) {
  const en = row.lang === "en";
  const t = (pt, english) => (en ? english : pt);
  const title = code
    ? t("Seu código de confirmação", "Your verification code")
    : t("Confirme seus alertas", "Confirm your alerts");
  return render({
    en,
    subject: title + t(" do Geowatch", " for Geowatch"),
    title,
    lead: code
      ? t(
          "Digite o código no Geowatch em até 10 minutos. Não compartilhe este código.",
          "Enter this code in Geowatch within 10 minutes. Never share it.",
        )
      : t(
          "Seus alertas ainda não estão ativos.",
          "Your alerts are still pending.",
        ),
    code,
    body: code
      ? t(
          "Já usou o código? Está tudo certo. Se preferir ativar pelo link, você tem 24 horas.",
          "Already used the code? You’re all set. If you prefer to use the link instead, it’s valid for 24 hours.",
        )
      : t(
          "Revise sua região e confirme os alertas em até 24 horas.",
          "Review your area and confirm your alerts within 24 hours.",
        ),
    action: t("Revisar alertas", "Review alerts"),
    url: home + "?country=" + row.country + "#confirm/" + token,
    footer: t(
      "Não solicitou estes alertas? Não confirme.",
      "Didn’t request these alerts? Don’t confirm.",
    ),
    stop: t("Excluir solicitação", "Delete request"),
    removal: row.removal,
  });
}

export function eventEmail(s, event, removal) {
  const en = s.lang === "en";
  const loc = [s.area, s.city, s.state].filter(Boolean).join(", ");
  const postal =
    s.country === "BR"
      ? "CEP " + s.postal.slice(0, 5) + "-" + s.postal.slice(5)
      : "ZIP Code " + s.postal;
  return render({
    en,
    subject: "Geowatch · " + event.event + " · " + s.city,
    title: event.event,
    lead: loc + " · " + postal,
    body: event.detail,
    action: en ? "Open Geowatch" : "Abrir o Geowatch",
    url: home + "?country=" + s.country,
    footer: en
      ? "Follow local emergency guidance."
      : "Siga as orientações das autoridades locais.",
    stop: en
      ? "Unsubscribe and delete subscription"
      : "Cancelar e excluir inscrição",
    removal,
  });
}
