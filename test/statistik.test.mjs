import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import worker from "../worker/index.js";
import { heute, quelle, kampagne, SCHRITTE } from "../worker/statistik.js";
import { d1 } from "./d1.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://darian-krauss.example";
const HANDY = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const SEITEN = new Set(["/", "/termin/", "/termin/danke/", "/leitfaden/", "/leitfaden/danke/", "/finanz-check/"]);
const STATISTIK_HTML = readFileSync(join(ROOT, "src/pages/statistik/index.html"), "utf8");

let abrufe;
const ASSETS = {
  async fetch(req) {
    abrufe.push(req);
    const pfad = new URL(req.url).pathname;
    const html = { "Content-Type": "text/html; charset=utf-8" };
    if (pfad === "/statistik/") return new Response(STATISTIK_HTML, { headers: { ...html, ETag: '"s1"' } });
    if (pfad.startsWith("/assets/")) return new Response("body{}", { headers: { "Content-Type": "text/css" } });
    if (!SEITEN.has(pfad)) return new Response("<!doctype html><title>404</title>", { status: 404, headers: html });
    if (req.headers.get("If-None-Match") === '"v1"') return new Response(null, { status: 304 });
    return new Response(`<!doctype html><title>${pfad}</title>`, { headers: html });
  },
};

let db;
let fehler;
let original;
beforeEach(() => {
  abrufe = [];
  db = d1();
  fehler = [];
  original = { fetch: globalThis.fetch, warn: console.warn, error: console.error };
  console.warn = () => {};
  console.error = (m) => fehler.push(String(m));
  globalThis.fetch = async () => new Response("ok");
});
afterEach(() => {
  globalThis.fetch = original.fetch;
  console.warn = original.warn;
  console.error = original.error;
});

const env = (extra = {}) => ({ ASSETS, STATS: db, ...extra });

/* Seitenaufruf, wie ihn ein Browser schickt */
function aufruf(pfad, { headers = {}, land = "DE", method = "GET" } = {}) {
  const req = new Request(ORIGIN + pfad, {
    method,
    headers: {
      "User-Agent": HANDY,
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "document",
      ...headers,
    },
  });
  if (land) Object.defineProperty(req, "cf", { value: { country: land } });
  return req;
}

/* Wie Cloudflare: Antwort holen und warten, bis der Worker im Hintergrund fertig ist */
async function laden(req, e = env()) {
  const offen = [];
  const res = await worker.fetch(req, e, { waitUntil: (p) => offen.push(p) });
  await Promise.all(offen);
  return res;
}

function schritt(body, headers = {}) {
  return new Request(`${ORIGIN}/api/schritt`, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8", Origin: ORIGIN, "User-Agent": HANDY, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/* ---------- Seitenaufrufe ---------- */

test("Besuch von außen: Aufruf, Besuch, Quelle, Kampagne, Gerät und Land", async () => {
  const res = await laden(
    aufruf("/termin/?utm_source=IG&utm_campaign=Herbst%202026", { headers: { Referer: "https://l.instagram.com/" } }),
  );
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "<!doctype html><title>/termin/</title>");
  assert.deepEqual(db.zeilen(), {
    "campaign instagram|herbst-2026": 1,
    "country DE": 1,
    "device mobil": 1,
    "entry /termin/": 1,
    "source instagram": 1,
    "view /termin/": 1,
  });
  assert.deepEqual(db.tage(), [heute()]);
});

test("Klick innerhalb der Seite und Neuladen zählen nur als Aufruf", async () => {
  await laden(aufruf("/leitfaden/", { headers: { Referer: `${ORIGIN}/` } }));
  await laden(aufruf("/leitfaden/", { headers: { Referer: "https://www.google.de/", "Cache-Control": "max-age=0" } }));
  assert.deepEqual(db.zeilen(), { "view /leitfaden/": 2 });
});

test("Herkunft: Suchmaschine, fremde Seite, direkt, ohne Land", async () => {
  await laden(aufruf("/", { headers: { Referer: "https://www.google.de/" } }));
  await laden(aufruf("/", { headers: { Referer: "https://www.example.org/artikel?x=1" } }));
  await laden(aufruf("/", { headers: { "User-Agent": MAC }, land: "" }));
  assert.deepEqual(db.zeilen(), {
    "country DE": 2,
    "device desktop": 1,
    "device mobil": 2,
    "entry /": 3,
    "source direkt": 1,
    "source example.org": 1,
    "source google": 1,
    "view /": 3,
  });
});

test("zählt nicht: Bots, Vorabladen, Skript-Abrufe, Dateien, 404, HEAD und abgeschaltete Browser", async () => {
  const faelle = [
    aufruf("/", { headers: { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" } }),
    aufruf("/", { headers: { "User-Agent": "WhatsApp/2.24.1 A" } }),
    aufruf("/", { headers: { "User-Agent": "" } }),
    aufruf("/", { headers: { "Sec-Purpose": "prefetch;prerender" } }),
    aufruf("/", { headers: { "Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty" } }),
    aufruf("/", { headers: { Accept: "application/json" } }),
    aufruf("/assets/style.css", { headers: { Accept: "text/css,*/*" } }),
    aufruf("/gibtsnicht/"),
    aufruf("/termin/", { method: "HEAD" }),
    aufruf("/termin/", { headers: { Cookie: "a=1; statistik=aus" } }),
    aufruf("/statistik/"),
  ];
  for (const req of faelle) await laden(req);
  assert.deepEqual(db.zeilen(), {});
});

test("Seite aus dem Browser-Cache (304) zählt als Aufruf", async () => {
  const res = await laden(aufruf("/termin/danke/", { headers: { "If-None-Match": '"v1"', Referer: `${ORIGIN}/termin/` } }));
  assert.equal(res.status, 304);
  assert.deepEqual(db.zeilen(), { "view /termin/danke/": 1 });
});

test("Tabelle entsteht beim ersten Zählen, danach wird hochgezählt", async () => {
  assert.deepEqual(db.zeilen(), {});
  for (let i = 0; i < 3; i++) await laden(aufruf("/finanz-check/", { headers: { Referer: `${ORIGIN}/` } }));
  assert.deepEqual(db.zeilen(), { "view /finanz-check/": 3 });
});

test("ohne Datenbank oder bei Datenbankfehlern kommt die Seite trotzdem", async () => {
  const ohne = await laden(aufruf("/termin/"), { ASSETS });
  assert.equal(ohne.status, 200);
  const kaputt = {
    prepare: () => ({ bind: () => ({}) }),
    batch: async () => {
      throw new Error("D1 ist gerade nicht erreichbar");
    },
  };
  const res = await laden(aufruf("/termin/"), env({ STATS: kaputt }));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "<!doctype html><title>/termin/</title>");
  assert.match(fehler.join("\n"), /Statistik konnte nicht schreiben: D1 ist gerade nicht erreichbar/);
});

/* ---------- Schritte im Funnel ---------- */

test("/api/schritt zählt bekannte Schritte", async () => {
  const res = await laden(schritt({ e: "termin:start" }));
  assert.equal(res.status, 204);
  await laden(schritt({ e: "finanz-check:frage1" }));
  await laden(schritt({ e: "finanz-check:frage1" }));
  assert.deepEqual(db.zeilen(), { "event finanz-check:frage1": 2, "event termin:start": 1 });
});

test("/api/schritt lehnt Unbekanntes, Anfragen, fremde Seiten und große Meldungen ab", async () => {
  assert.equal((await laden(schritt({ e: "termin:anfrage" }))).status, 400, "Anfragen zählt nur /api/lead");
  assert.equal((await laden(schritt({ e: "irgendwas" }))).status, 400);
  assert.equal((await laden(schritt({ e: ["termin:start"] }))).status, 400);
  assert.equal((await laden(schritt("{kein json"))).status, 400);
  assert.equal((await laden(schritt({ e: "termin:start", x: "y".repeat(600) }))).status, 413);
  assert.equal((await laden(schritt({ e: "termin:start" }, { Origin: "https://boese.example" }))).status, 403);
  const get = await laden(new Request(`${ORIGIN}/api/schritt`));
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Allow"), "POST");
  assert.deepEqual(db.zeilen(), {});
});

test("/api/schritt: Bots und abgeschaltete Browser bekommen 204, gezählt wird nichts", async () => {
  assert.equal((await laden(schritt({ e: "video:ton" }, { "User-Agent": "python-requests/2.32" }))).status, 204);
  assert.equal((await laden(schritt({ e: "video:ton" }, { Cookie: "statistik=aus" }))).status, 204);
  assert.equal((await laden(schritt({ e: "video:ton" }), { ASSETS })).status, 204, "ohne Datenbank");
  assert.deepEqual(db.zeilen(), {});
});

/* ---------- Anfragen ---------- */

const lead = {
  quelle: "leitfaden",
  vorname: "Lea",
  email: "lea@example.de",
  phone: "0176 1234567",
  einwilligung: true,
  hinweisfeld: "",
  seite: "/leitfaden/",
  t: 9000,
};

function anfrage(body, headers = {}) {
  return new Request(`${ORIGIN}/api/lead`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, "User-Agent": HANDY, ...headers },
    body: JSON.stringify(body),
  });
}

test("angenommene Anfragen zählen je Formular und Kampagne", async () => {
  const e = env({ LEAD_WEBHOOK_URL: "https://crm.example/hook" });
  assert.equal((await laden(anfrage({ ...lead, utm: { utm_source: "instagram", utm_medium: "bio" } }), e)).status, 200);
  assert.equal((await laden(anfrage({ ...lead, quelle: "termin", thema: ["Vorsorge"], sprache: "Lautsprache" }), e)).status, 200);
  // Ohne Webhook nimmt die Seite die Anfrage auch an (nur Log), also zählt sie.
  assert.equal((await laden(anfrage({ ...lead, quelle: "finanz-check" }))).status, 200);
  assert.deepEqual(db.zeilen(), {
    "event finanz-check:anfrage": 1,
    "event leitfaden:anfrage": 1,
    "event termin:anfrage": 1,
    "lead_campaign instagram|bio": 1,
  });
});

test("nicht gezählt: Honigtopf, fehlerhafte Angaben, Zustellfehler, abgeschaltete Browser", async () => {
  const e = env({ LEAD_WEBHOOK_URL: "https://crm.example/hook" });
  await laden(anfrage({ ...lead, hinweisfeld: "spam" }), e);
  await laden(anfrage({ ...lead, email: "kaputt" }), e);
  await laden(anfrage(lead, { Cookie: "statistik=aus" }), e);
  globalThis.fetch = async () => new Response("", { status: 500 });
  assert.equal((await laden(anfrage(lead), e)).status, 502);
  assert.deepEqual(db.zeilen(), {});
});

/* ---------- /statistik/ ---------- */

test("/statistik/ zeigt, ob dieser Browser mitgezählt wird", async () => {
  const an = await laden(aufruf("/statistik/", { headers: { "If-None-Match": '"s1"' } }));
  assert.equal(an.status, 200);
  assert.equal(an.headers.get("Cache-Control"), "no-store");
  assert.equal(an.headers.get("ETag"), null);
  assert.equal(abrufe.at(-1).headers.get("If-None-Match"), null, "ohne Bedingung abrufen, sonst käme 304 mit altem Zustand");
  const htmlAn = await an.text();
  assert.ok(htmlAn.includes("Dieser Browser wird mitgezählt."));
  assert.ok(htmlAn.includes('name="zaehlen" value="aus"'));
  assert.equal(htmlAn.includes("wird nicht mitgezählt"), false);
  assert.equal(htmlAn.includes("<!--statistik:"), false);

  const aus = await laden(aufruf("/statistik/", { headers: { Cookie: "statistik=aus" } }));
  const htmlAus = await aus.text();
  assert.ok(htmlAus.includes("Dieser Browser wird nicht mitgezählt."));
  assert.ok(htmlAus.includes('name="zaehlen" value="an"'));
  assert.equal(htmlAus.includes("Dieser Browser wird mitgezählt."), false);
});

test("/statistik/ setzt und löscht das Cookie nur auf Wunsch der eigenen Seite", async () => {
  const post = (wert, origin = ORIGIN) =>
    new Request(`${ORIGIN}/statistik/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: origin },
      body: `zaehlen=${wert}`,
    });
  const aus = await laden(post("aus"));
  assert.equal(aus.status, 303);
  assert.equal(aus.headers.get("Location"), "/statistik/");
  assert.equal(aus.headers.get("Set-Cookie"), "statistik=aus; Path=/; Max-Age=63072000; SameSite=Lax; Secure; HttpOnly");
  const an = await laden(post("an"));
  assert.equal(an.headers.get("Set-Cookie"), "statistik=; Path=/; Max-Age=0; SameSite=Lax; Secure; HttpOnly");
  const fremd = await laden(post("aus", "https://boese.example"));
  assert.equal(fremd.status, 403);
  assert.equal(fremd.headers.get("Set-Cookie"), null);
});

/* ---------- Bausteine ---------- */

test("Kalendertag gilt in deutscher Zeit, auch beim Jahreswechsel und in der Sommerzeit", () => {
  assert.equal(heute(new Date("2026-12-31T22:59:00Z")), "2026-12-31");
  assert.equal(heute(new Date("2026-12-31T23:00:00Z")), "2027-01-01");
  assert.equal(heute(new Date("2026-06-30T21:59:00Z")), "2026-06-30");
  assert.equal(heute(new Date("2026-06-30T22:00:00Z")), "2026-07-01");
});

test("Quelle: Kampagnen-Link vor Herkunftsseite, Kurznamen, Google Ads, Facebook-Klicks", () => {
  const p = (s) => new URLSearchParams(s);
  assert.equal(quelle(p("utm_source=FB"), "www.google.de"), "facebook");
  assert.equal(quelle(p("utm_source=Mein Newsletter!"), ""), "mein-newsletter");
  assert.equal(quelle(p("gclid=abc"), "www.google.de"), "google-ads");
  assert.equal(quelle(p("fbclid=abc"), ""), "facebook");
  assert.equal(quelle(p(""), "lm.facebook.com"), "facebook");
  assert.equal(quelle(p(""), "com.google.android.gm"), "gmail");
  assert.equal(quelle(p(""), "www.youtube.com"), "youtube");
  assert.equal(quelle(p(""), ""), "direkt");
});

test("Kampagne: Quelle und utm_campaign, sonst utm_medium", () => {
  const k = (o) => kampagne((n) => o[n] || "");
  assert.equal(k({ utm_source: "instagram", utm_medium: "bio" }), "instagram|bio");
  assert.equal(k({ utm_source: "facebook", utm_medium: "paid", utm_campaign: "Stufe 3 Termin" }), "facebook|stufe-3-termin");
  assert.equal(k({ utm_campaign: "folge-01" }), "ohne-quelle|folge-01");
  assert.equal(k({ utm_source: "ig" }), "instagram|ohne-kampagne");
  assert.equal(k({}), "");
});

/* ---------- statistik.js im Browser ---------- */

function browser({ beacon = true } = {}) {
  const gesendet = [];
  const zugriffe = [];
  let klick;
  const ctx = {
    navigator: {
      sendBeacon: (url, daten) => {
        gesendet.push({ weg: "beacon", url, daten });
        return beacon;
      },
    },
    fetch: (url, init) => {
      gesendet.push({ weg: "fetch", url, daten: init.body, keepalive: init.keepalive });
      return Promise.resolve();
    },
    document: {
      addEventListener: (typ, fn) => {
        if (typ === "click") klick = fn;
      },
    },
  };
  Object.defineProperty(ctx.document, "cookie", {
    get: () => zugriffe.push("cookie"),
    set: () => zugriffe.push("cookie"),
  });
  for (const name of ["localStorage", "sessionStorage", "indexedDB"]) {
    Object.defineProperty(ctx, name, { get: () => zugriffe.push(name) });
  }
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(ROOT, "src/static/assets/statistik.js"), "utf8"), ctx);
  return {
    statistik: (name) => ctx.statistik(name),
    klicken(attrs) {
      const el = attrs ? { getAttribute: (n) => attrs[n] ?? null } : null;
      klick({ target: { closest: () => el } });
    },
    gesendet,
    zugriffe,
  };
}

test("statistik.js meldet jeden Schritt einmal und speichert nichts im Browser", () => {
  const b = browser();
  b.statistik("termin:start");
  b.statistik("termin:start");
  b.statistik("");
  b.klicken({ "data-statistik": "danke:termin" });
  b.klicken({ href: "https://wa.me/4917612345678?text=Hallo" });
  b.klicken({ href: "mailto:hallo@example.de" });
  b.klicken({ href: "/termin/" });
  b.klicken(null);
  assert.deepEqual(
    b.gesendet.map((g) => [g.weg, g.url, g.daten]),
    [
      ["beacon", "/api/schritt", '{"e":"termin:start"}'],
      ["beacon", "/api/schritt", '{"e":"danke:termin"}'],
      ["beacon", "/api/schritt", '{"e":"kontakt:whatsapp"}'],
      ["beacon", "/api/schritt", '{"e":"kontakt:email"}'],
    ],
  );
  assert.deepEqual(b.zugriffe, [], "kein Zugriff auf Cookies oder Speicher");
});

test("statistik.js nutzt fetch mit keepalive, wenn sendBeacon nicht geht", () => {
  const b = browser({ beacon: false });
  b.statistik("video:ton");
  assert.deepEqual(b.gesendet.at(-1), { weg: "fetch", url: "/api/schritt", daten: '{"e":"video:ton"}', keepalive: true });
});

/* ---------- Seiten und Worker passen zusammen ---------- */

function quellen(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? quellen(join(dir, e.name)) : [readFileSync(join(dir, e.name), "utf8")],
  );
}

test("jeder Schritt, den die Seiten melden, ist im Worker erlaubt und umgekehrt", () => {
  const seiten = quellen(join(ROOT, "src/pages")).join("\n");
  const main = readFileSync(join(ROOT, "src/static/assets/main.js"), "utf8");
  const check = readFileSync(join(ROOT, "src/static/assets/finanz-check.js"), "utf8");
  const skript = readFileSync(join(ROOT, "src/static/assets/statistik.js"), "utf8");

  const gemeldet = new Set([
    ...[...seiten.matchAll(/data-statistik="([^"]+)"/g)].map((m) => m[1]),
    ...[...seiten.matchAll(/data-quelle="([^"]+)"/g)].map((m) => `${m[1]}:start`), // main.js: erste Eingabe
    ...[...`${main}\n${skript}`.matchAll(/(?:zaehlen\(|name = )"([a-z-]+:[a-z0-9-]+)"/g)].map((m) => m[1]),
  ]);
  assert.match(main, /zaehlen\(form\.getAttribute\("data-quelle"\) \+ ":start"\)/);
  assert.match(check, /window\.statistik\("finanz-check:frage" \+ \(schritt \+ 1\)\)/);
  const fragen = (check.match(/\{ feld: "/g) || []).length;
  assert.equal(fragen, 5);
  for (let i = 1; i <= fragen; i++) gemeldet.add(`finanz-check:frage${i}`);

  assert.deepEqual([...gemeldet].sort(), [...SCHRITTE].sort());
});
