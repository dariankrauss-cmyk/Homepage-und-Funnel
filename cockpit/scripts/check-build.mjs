// Prüft den fertigen Build in out/, bevor er veröffentlicht wird. Läuft nach
// jedem "npm run build", also auch bei Cloudflare vor dem Veröffentlichen,
// und schlägt fehl, statt still weiterzumachen:
//
// 1. Kein Testmodus im Produktions-Build (simulierter Tarif), weder der
//    Speicher noch die Oberfläche (src/components/plan/TestTools.tsx).
// 2. Keine Geheimnisse im Browser-Code: Stripe-Schlüssel, Webhook-Secret,
//    Supabase service_role oder ein privater Signaturschlüssel.
// 3. Mit NEXT_PUBLIC_PLAN_SOURCE=server sind alle öffentlichen Werte gesetzt,
//    und der Freischaltungs-Schlüssel ist wirklich der öffentliche.
//
// Aufruf: node scripts/check-build.mjs [Ordner]   (Standard: out/)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2] ?? new URL("../out/", import.meta.url).pathname;
const env = process.env;
const errors = [];

/** Spuren des Testmodus: sein Speicherschlüssel und jeder sichtbare Text. */
const TEST_MARKERS = ["cockpit-devplan", "Testmodus"];
/** Präfixe geheimer Schlüssel; öffentliche (pk_…, sb_publishable_…) sind erlaubt. */
const SECRET_PREFIXES = ["sk_live_", "sk_test_", "rk_live_", "rk_test_", "whsec_", "sb_secret_"];
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
/** Ein privater EC-Schlüssel als JWK hat "d"; der öffentliche nicht. */
const PRIVATE_JWK = /"crv"\s*:\s*"P-256"[^{}]*"d"\s*:|"d"\s*:\s*"[A-Za-z0-9_-]{20,}"[^{}]*"crv"\s*:\s*"P-256"/;

const devTools = env.NEXT_PUBLIC_DEV_TOOLS === "1";
const server = env.NEXT_PUBLIC_PLAN_SOURCE === "server";
// Cloudflare Workers Builds setzt WORKERS_CI. Dort wird veröffentlicht.
const publishing = server || Boolean(env.WORKERS_CI);

if (devTools && publishing) {
  errors.push(
    "NEXT_PUBLIC_DEV_TOOLS=1 ist in einem Build zum Veröffentlichen gesetzt. Der Testmodus darf dort nicht enthalten sein: Variable entfernen.",
  );
}

if (server) {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY", "NEXT_PUBLIC_LEGAL_BASE"].filter((k) => !env[k]);
  if (missing.length) errors.push(`Für NEXT_PUBLIC_PLAN_SOURCE=server fehlen: ${missing.join(", ")}.`);
  // Ohne erreichbare Rechtstexte (Impressum, AGB, Widerruf, Kündigung) kein Verkauf.
  if (env.NEXT_PUBLIC_LEGAL_BASE && !/^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(env.NEXT_PUBLIC_LEGAL_BASE.trim().replace(/\/+$/, ""))) {
    errors.push("NEXT_PUBLIC_LEGAL_BASE muss eine https-Adresse sein, etwa https://example.de (dort liegen /impressum, /datenschutz, /agb, /widerruf, /kuendigen).");
  }
  const raw = env.NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY;
  if (raw) {
    let key = null;
    try {
      key = JSON.parse(raw);
    } catch {
      errors.push("NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY ist kein JSON. Den öffentlichen Schlüssel aus npm run key:entitlements einsetzen.");
    }
    if (key && typeof key === "object") {
      if ("d" in key) {
        errors.push("NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY enthält den PRIVATEN Schlüssel (Feld d). Sofort neuen Schlüssel erzeugen und nur den öffentlichen eintragen.");
      } else if (key.kty !== "EC" || key.crv !== "P-256" || !key.x || !key.y) {
        errors.push("NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY ist kein öffentlicher ES256-Schlüssel (kty EC, crv P-256, x, y).");
      }
    }
  }
}

const jwtRole = (payload) => {
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role ?? null;
  } catch {
    return null;
  }
};

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|txt|json|css|map)$/.test(name)) files.push(p);
  }
};
walk(OUT);

const rel = (p) => p.slice(OUT.length).replace(/^\//, "");
for (const p of files) {
  const text = readFileSync(p, "utf8");
  if (!devTools) for (const m of TEST_MARKERS) if (text.includes(m)) errors.push(`Testmodus im Produktions-Build: ${rel(p)} enthält „${m}“.`);
  for (const m of SECRET_PREFIXES) if (text.includes(m)) errors.push(`Geheimer Schlüssel im Browser-Code: ${rel(p)} enthält „${m}…“.`);
  for (const [, payload] of text.matchAll(JWT)) {
    if (jwtRole(payload) === "service_role") errors.push(`Supabase service_role-Schlüssel im Browser-Code: ${rel(p)}.`);
  }
  // Im Bundle steht ein eingesetzter Wert oft als String mit \" statt ".
  if (PRIVATE_JWK.test(text.replace(/\\"/g, '"'))) errors.push(`Privater Signaturschlüssel im Browser-Code: ${rel(p)}.`);
}

if (errors.length) {
  console.error(`check-build: Build nicht veröffentlichen.\n- ${[...new Set(errors)].join("\n- ")}`);
  process.exit(1);
}
console.log(
  devTools
    ? "check-build: Testbuild mit Testmodus (NEXT_PUBLIC_DEV_TOOLS=1), nicht veröffentlichen. Keine Geheimnisse gefunden."
    : `check-build: Produktions-Build ohne Testmodus und ohne Geheimnisse${server ? ", Tarife vom Server" : ""}.`,
);
