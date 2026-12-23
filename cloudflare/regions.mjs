import { isRural } from "../worker/cloud.mjs";
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function normalizePostal(country, raw) {
  const pattern =
    country === "BR" ? /^\d{5}-?\d{3}$/ : country === "US" ? /^\d{5}$/ : null;
  if (typeof raw !== "string" || !pattern?.test(raw.trim()))
    throw new Problem("postal");
  return raw.trim().replace("-", "");
}
export const clean = (s) =>
  typeof s === "string"
    ? s
        .trim()
        .replace(/[\x00-\x1f]/g, " ")
        .slice(0, 100)
    : "";
export const fold = (s) =>
  clean(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function namedDistrict(area, city) {
  const name = fold(area);
  return (
    !!name &&
    !isRural(area) &&
    name !== fold(city) &&
    !/^(?:(?:area|zona|perimetro)?urban[ao]|sede|municipio|cidade|distritosede|naoinformad[ao]|sem(?:bairro|nome)|ignorado|outros|nd)$/.test(
      name,
    )
  );
}
export function distance(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
async function lookup(url, request) {
  const res = await request(url, {
    signal: AbortSignal.timeout(6000),
    redirect: "manual",
  });
  if (res.status === 404) throw new Problem("postal");
  if (!res.ok) throw new Problem("lookup", 503);
  return res.json();
}
export async function resolveRegion(country, postal, cities, request = fetch) {
  let city,
    state,
    area = "",
    id = "",
    lat,
    lng,
    approx = false;
  try {
    if (country === "US") {
      const d = await lookup("https://api.zippopotam.us/us/" + postal, request);
      if (
        d["country abbreviation"] !== "US" ||
        d["post code"] !== postal ||
        !d.places?.length
      )
        throw new Problem("postal");
      const p = d.places[0];
      city = clean(p["place name"]);
      state = clean(p["state abbreviation"]);
      lat = Number(p.latitude);
      lng = Number(p.longitude);
      if (!(lat >= 18 && lat <= 72 && lng >= -180 && lng <= -65))
        throw new Problem("coverage");
    } else {
      let d;
      // Prefer a postcode-level point. Some providers return a shared municipal center.
      try {
        const a = await lookup(
          "https://cep.awesomeapi.com.br/json/" + postal,
          request,
        );
        if (
          a.cep === postal &&
          a.city_ibge &&
          a.city &&
          a.state &&
          a.lat &&
          a.lng
        ) {
          d = {
            cep: a.cep,
            city: a.city,
            state: a.state,
            neighborhood: a.district,
            ibge: { city: a.city_ibge },
            location: { coordinates: { latitude: a.lat, longitude: a.lng } },
          };
        }
      } catch {}
      if (!d) {
        approx = true;
        try {
          d = await lookup(
            "https://brasilapi.com.br/api/cep/v2/" + postal,
            request,
          );
        } catch {}
      }
      if (d?.cep !== postal || !d.city || !d.ibge?.city) {
        d = await lookup(
          "https://viacep.com.br/ws/" + postal + "/json/",
          request,
        );
        if (d.erro || d.cep?.replace("-", "") !== postal)
          throw new Problem("postal");
        city = clean(d.localidade);
        state = clean(d.uf);
        area = clean(d.bairro);
        id = clean(d.ibge);
      } else {
        city = clean(d.city);
        state = clean(d.state);
        area = clean(d.neighborhood);
        id = String(d.ibge.city);
        lat = Number(d.location?.coordinates?.latitude);
        lng = Number(d.location?.coordinates?.longitude);
      }
      const c = cities[id];
      if (!/^\d{7}$/.test(id) || !c) throw new Problem("lookup", 503);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        distance({ lat, lng }, { lat: c[1], lng: c[2] }) > 100
      ) {
        lat = c[1];
        lng = c[2];
        approx = true;
      }
    }
    if (!city || !/^[A-Z]{2}$/.test(state)) throw new Problem("lookup", 503);
    return { country, postal, city, state, area, id, lat, lng, approx };
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem("lookup", 503);
  }
}
export function mailbox(value) {
  const address = typeof value === "string" ? value.trim().toLowerCase() : "";
  const [local, domain, ...extra] = address.split("@");
  if (
    !domain ||
    extra.length ||
    address.length > 254 ||
    local.length > 64 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !/\.[a-z]{2,63}$/.test(domain) ||
    domain
      .split(".")
      .some((x) => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) ||
    /(^|\.)(example\.(com|net|org)|example|invalid|test|localhost)$/.test(
      domain,
    )
  )
    throw new Problem("email");
  return address;
}
export async function checkMailDomain(address, request = fetch) {
  const name = address.split("@")[1];
  try {
    const r = await request(
      "https://cloudflare-dns.com/dns-query?type=MX&name=" + name,
      {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(5000),
        redirect: "manual",
      },
    );
    if (!r.ok) throw new Error();
    const d = await r.json();
    if (d.Status === 3) throw new Problem("email");
    if (d.Status !== 0) throw new Error();
    if (
      !d.Answer?.some(
        (a) => a.type === 15 && /^\d+\s+[^.\s][^\s]*\.[^\s]+/.test(a.data),
      )
    )
      throw new Problem("email");
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem("dns", 503);
  }
}
