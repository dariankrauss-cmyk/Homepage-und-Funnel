/*
  Besucherstatistik ohne Cookies und ohne personenbezogene Daten.

  Gespeichert werden nur Tagessummen in der Cloudflare-D1-Datenbank STATS,
  eine Zeile je Tag, Art und Wert, zum Beispiel „2026-12-09 · view · /termin/ · 41“.
  Nicht gespeichert werden IP-Adressen, Browser-Kennungen, Uhrzeiten,
  vollständige Herkunftsadressen oder Kennungen jeder Art. Aus den Zahlen
  lässt sich deshalb kein einzelner Besuch und keine Person nachverfolgen.

  Woher die Zahlen kommen:
  - Seitenaufrufe zählt dieser Worker selbst, wenn er eine Seite ausliefert
    (run_worker_first in wrangler.jsonc). Im Browser läuft dafür kein Skript.
  - Ein Besuch ist ein Aufruf, der von außen kommt: ohne Herkunftsseite oder
    von einer fremden Seite, nicht durch Neuladen. Nur dafür zählen Quelle,
    Kampagne, Gerätetyp und Land.
  - Schritte im Funnel („Formular begonnen“, „Frage 1 beantwortet“ …) meldet
    statistik.js an POST /api/schritt, nur mit festen Namen aus SCHRITTE.
  - Anfragen zählt /api/lead, sobald ein Formular angenommen wurde.

  Ohne Datenbank (STATS nicht eingerichtet) läuft die Seite wie bisher, es
  wird nur nichts gezählt. Unter /statistik/ kann jeder Browser die Zählung
  für sich abschalten (Cookie „statistik=aus“, nur auf eigenen Wunsch).
*/

const ANLEGEN = `CREATE TABLE IF NOT EXISTS site_stats (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, key)
) WITHOUT ROWID`;
const HOCHZAEHLEN =
  "INSERT INTO site_stats (day, kind, key, n) VALUES (?1, ?2, ?3, 1) " +
  "ON CONFLICT (day, kind, key) DO UPDATE SET n = n + 1";

/* Schritte, die der Browser melden darf. Anfragen zählt nur der Server. */
export const SCHRITTE = new Set([
  "termin:start",
  "termin:kalender",
  "leitfaden:start",
  "danke:termin",
  "finanz-check:frage1",
  "finanz-check:frage2",
  "finanz-check:frage3",
  "finanz-check:frage4",
  "finanz-check:frage5",
  "finanz-check:start",
  "kontakt:whatsapp",
  "kontakt:email",
  "video:ton",
]);

/* Suchmaschinen, Link-Vorschauen, Prüfdienste und Skripte zählen nicht mit */
const BOT =
  /bot|crawl|spider|slurp|archiv|preview|scan|monitor|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|discord|slack|skype|curl|wget|python|java\/|go-http|okhttp|axios|node|libwww|httpclient|phantom|puppeteer|playwright|selenium/i;

/* Kurznamen in Kampagnen-Links */
const ALIAS = { ig: "instagram", insta: "instagram", fb: "facebook", yt: "youtube", li: "linkedin", wa: "whatsapp", tt: "tiktok", tw: "x", twitter: "x" };

/* Herkunftsseiten mit bekanntem Namen. Sonst zählt die Domain ohne www. */
const HERKUNFT = [
  ["gmail", /^com\.google\.android\.gm$|^mail\.google\.com$/], // vor google prüfen
  ["google", /(^|\.)google\.[a-z.]+$|^com\.google\.android\.googlequicksearchbox$/],
  ["bing", /(^|\.)bing\.com$/],
  ["duckduckgo", /(^|\.)duckduckgo\.com$/],
  ["ecosia", /(^|\.)ecosia\.org$/],
  ["instagram", /(^|\.)instagram\.com$|^com\.instagram\.android$/],
  ["facebook", /(^|\.)facebook\.com$|(^|\.)fb\.(com|me)$|^com\.facebook\.(katana|orca)$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["youtube", /(^|\.)youtube\.com$|(^|\.)youtu\.be$/],
  ["linkedin", /(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/],
  ["whatsapp", /(^|\.)whatsapp\.com$|^wa\.me$/],
  ["x", /(^|\.)twitter\.com$|(^|\.)x\.com$|^t\.co$/],
  ["threads", /(^|\.)threads\.(net|com)$/],
  ["pinterest", /(^|\.)pinterest\.[a-z.]+$/],
  ["spotify", /(^|\.)spotify\.com$/],
];

const SEITE = /^\/(?:[a-z0-9-]+\/)*$/; // "/", "/termin/", "/leitfaden/danke/"
const TAG = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" });
const ZWEI_JAHRE = 60 * 60 * 24 * 730;

/* Kalendertag in Deutschland, z. B. "2026-12-09" */
export function heute(jetzt = new Date()) {
  const t = Object.fromEntries(TAG.formatToParts(jetzt).map((p) => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}`;
}

/* ---------- Was gezählt wird ---------- */

/* Seitenaufruf, nachdem die Seite ausgeliefert wurde. Wirft nie. */
export function seitenaufruf(request, antwort, env, ctx) {
  try {
    if (!env.STATS || request.method !== "GET") return;
    const url = new URL(request.url);
    if (!istSeite(url, antwort) || !navigation(request) || !mitzaehlen(request)) return;
    const zeilen = [["view", url.pathname]];
    const besuch = vonAussen(request, url);
    if (besuch) {
      zeilen.push(["entry", url.pathname], ["source", besuch.quelle], ["device", geraet(request)]);
      if (besuch.kampagne) zeilen.push(["campaign", besuch.kampagne]);
      const land = request.cf?.country;
      if (/^[A-Z]{2}$/.test(land || "") && land !== "XX" && land !== "T1") zeilen.push(["country", land]);
    }
    hintergrund(ctx, schreiben(env.STATS, zeilen));
  } catch (e) {
    console.error(`Statistik: Seitenaufruf nicht gezählt (${e?.message || e})`);
  }
}

/* Schritt im Funnel, gemeldet von statistik.js über POST /api/schritt */
export async function schritt(request, env, ctx) {
  const text = await request.text();
  if (text.length > 512) return leer(413);
  let name;
  try {
    name = JSON.parse(text)?.e;
  } catch {
    return leer(400);
  }
  if (typeof name !== "string" || !SCHRITTE.has(name)) return leer(400);
  if (env.STATS && mitzaehlen(request)) hintergrund(ctx, schreiben(env.STATS, [["event", name]]));
  return leer(204);
}

/* Angenommene Anfrage aus /api/lead. Wirft nie. */
export function anfrage(request, env, ctx, quelle, utm) {
  try {
    if (!env.STATS || !mitzaehlen(request)) return;
    const zeilen = [["event", `${quelle}:anfrage`]];
    const werte = utm && typeof utm === "object" && !Array.isArray(utm) ? utm : {};
    const k = kampagne((name) => (typeof werte[name] === "string" ? werte[name] : ""));
    if (k) zeilen.push(["lead_campaign", k]);
    hintergrund(ctx, schreiben(env.STATS, zeilen));
  } catch (e) {
    console.error(`Statistik: Anfrage nicht gezählt (${e?.message || e})`);
  }
}

/* ---------- /statistik/: Zählung für diesen Browser ab- oder anschalten ---------- */

export function abgeschaltet(request) {
  return /(?:^|;\s*)statistik=aus(?:;|$)/.test(request.headers.get("Cookie") || "");
}

/* Zeigt die Seite aus dist/statistik/ mit dem passenden Zustand */
export async function statistikSeite(request, env) {
  // Ohne Bedingungen abrufen, sonst käme ein „304 unverändert“ mit altem Zustand zurück.
  const antwort = await env.ASSETS.fetch(new Request(request.url, { headers: { Accept: "text/html" } }));
  if (antwort.status !== 200 || !(antwort.headers.get("Content-Type") || "").startsWith("text/html")) return antwort;
  const zustand = abgeschaltet(request) ? "aus" : "an";
  const html = (await antwort.text()).replace(
    /<!--statistik:(an|aus)-->([\s\S]*?)<!--\/statistik:\1-->/g,
    (_, z, inhalt) => (z === zustand ? inhalt : ""),
  );
  const headers = new Headers(antwort.headers);
  headers.set("Cache-Control", "no-store");
  headers.delete("ETag");
  headers.delete("Content-Length");
  return new Response(html, { status: 200, headers });
}

/* Formular auf /statistik/ setzt oder löscht das Cookie und lädt die Seite neu */
export async function umschalten(request) {
  const text = await request.text();
  if (text.length > 200) return leer(413);
  const aus = new URLSearchParams(text).get("zaehlen") === "aus";
  const cookie = aus
    ? `statistik=aus; Path=/; Max-Age=${ZWEI_JAHRE}; SameSite=Lax; Secure; HttpOnly`
    : "statistik=; Path=/; Max-Age=0; SameSite=Lax; Secure; HttpOnly";
  return new Response(null, {
    status: 303,
    headers: { Location: "/statistik/", "Set-Cookie": cookie, "Cache-Control": "no-store" },
  });
}

/* ---------- Bausteine ---------- */

/* Kein Bot und nicht abgeschaltet */
export function mitzaehlen(request) {
  const ua = request.headers.get("User-Agent") || "";
  return Boolean(ua) && !BOT.test(ua) && !abgeschaltet(request);
}

/* Nur ausgelieferte Seiten, keine Dateien und keine 404 */
function istSeite(url, antwort) {
  if (url.pathname.length > 80 || !SEITE.test(url.pathname) || url.pathname === "/statistik/") return false;
  if (antwort.status === 304) return true;
  return antwort.status === 200 && (antwort.headers.get("Content-Type") || "").startsWith("text/html");
}

/* Echte Navigation im Browser, kein Vorabladen und kein Abruf durch Skripte */
function navigation(request) {
  const h = request.headers;
  if (/prefetch|prerender/i.test(`${h.get("Sec-Purpose") || ""} ${h.get("Purpose") || ""}`)) return false;
  const modus = h.get("Sec-Fetch-Mode");
  const ziel = h.get("Sec-Fetch-Dest");
  if (modus && modus !== "navigate") return false;
  if (ziel && ziel !== "document") return false;
  return (h.get("Accept") || "").includes("text/html");
}

/* Besuch = Aufruf von außen. Klicks innerhalb der Seite und Neuladen zählen nicht. */
function vonAussen(request, url) {
  const h = request.headers;
  if (/max-age=0|no-cache/i.test(h.get("Cache-Control") || "") || /no-cache/i.test(h.get("Pragma") || "")) return null;
  const ref = herkunftsHost(h.get("Referer"));
  if (ref && ohneWww(ref) === ohneWww(url.hostname)) return null;
  const p = url.searchParams;
  return { quelle: quelle(p, ref), kampagne: kampagne((name) => p.get(name) || "") };
}

function herkunftsHost(referer) {
  if (!referer) return "";
  try {
    return new URL(referer).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const ohneWww = (host) => host.replace(/^www\./, "");

function wort(v, max = 40) {
  return String(v || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9äöüß._+-]/g, "")
    .slice(0, max);
}

/* Woher der Besuch kommt: Kampagnen-Link vor Herkunftsseite, sonst „direkt“ */
export function quelle(params, ref = "") {
  const utm = wort(params.get("utm_source"));
  if (utm) return ALIAS[utm] || utm;
  if (params.get("gclid")) return "google-ads";
  if (ref) {
    for (const [name, muster] of HERKUNFT) if (muster.test(ref)) return name;
    const domain = ohneWww(ref).replace(/[^a-z0-9.-]/g, "").slice(0, 60);
    if (domain) return domain;
  }
  if (params.get("fbclid")) return "facebook";
  return "direkt";
}

/* Kampagne aus dem Link: "quelle|kampagne", Kampagne ist utm_campaign, sonst utm_medium */
export function kampagne(lesen) {
  const q = wort(lesen("utm_source"));
  const k = wort(lesen("utm_campaign"), 60) || wort(lesen("utm_medium"));
  if (!q && !k) return "";
  return `${ALIAS[q] || q || "ohne-quelle"}|${k || "ohne-kampagne"}`;
}

function geraet(request) {
  const ua = request.headers.get("User-Agent") || "";
  if (/iPad|Tablet|PlayBook|Silk|Kindle/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
  if (request.headers.get("Sec-CH-UA-Mobile") === "?1" || /Mobi|iPhone|iPod|Android|Windows Phone|Opera Mini/i.test(ua)) {
    return "mobil";
  }
  return "desktop";
}

/* ---------- Schreiben ---------- */

async function schreiben(db, zeilen, tag = heute()) {
  const befehle = () => zeilen.map(([art, wert]) => db.prepare(HOCHZAEHLEN).bind(tag, art, wert));
  try {
    await db.batch(befehle());
  } catch (e) {
    // Beim allerersten Zählen gibt es die Tabelle noch nicht.
    if (!/no such table/i.test(String(e?.message || e))) throw e;
    await db.prepare(ANLEGEN).run();
    await db.batch(befehle());
  }
}

/* Schreibt nach der Antwort weiter, damit niemand auf die Statistik wartet */
function hintergrund(ctx, arbeit) {
  const p = arbeit.catch((e) => console.error(`Statistik konnte nicht schreiben: ${e?.message || e}`));
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
}

function leer(status, extra = {}) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store", ...extra } });
}
