import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = new URL("./check-build.mjs", import.meta.url).pathname;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Legt einen Build-Ordner mit einer Datei an und prüft ihn wie nach "npm run build". */
function check(js: string, env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "check-build-"));
  dirs.push(dir);
  writeFileSync(join(dir, "app.js"), js);
  // Nur die angegebenen Variablen, nichts aus der eigenen Umgebung.
  const only = { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv;
  const r = spawnSync(process.execPath, [SCRIPT, dir], { env: only, encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiJ9.${b64({ iss: "supabase", role })}.c2lnbmF0dXJlX3NpZ25hdHVyZQ`;
const PUB = { kty: "EC", crv: "P-256", x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU", y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0" };
const SERVER = {
  NEXT_PUBLIC_PLAN_SOURCE: "server",
  NEXT_PUBLIC_SUPABASE_URL: "https://beispiel.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: jwt("anon"),
  NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY: JSON.stringify(PUB),
  NEXT_PUBLIC_LEGAL_BASE: "https://example.de",
};

describe("Build-Prüfung vor dem Veröffentlichen", () => {
  it("lässt einen sauberen Build durch", () => {
    const r = check(`const k="${jwt("anon")}";const p="pk_live_123";`);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Produktions-Build ohne Testmodus und ohne Geheimnisse");
  });

  it("stoppt den Testmodus im Produktions-Build, erlaubt ihn nur im lokalen Testbuild", () => {
    expect(check(`localStorage.getItem("cockpit-devplan")`).code).toBe(1);
    // Auch tote Oberfläche des Testmodus darf nicht im Build stehen.
    const ui = check(`jsx("b",{children:"Testmodus:"})`);
    expect(ui.code).toBe(1);
    expect(ui.out).toContain("Testmodus im Produktions-Build: app.js enthält „Testmodus“.");
    expect(check(`localStorage.getItem("cockpit-devplan")`, { NEXT_PUBLIC_DEV_TOOLS: "1" }).code).toBe(0);
    const ci = check(`localStorage.getItem("cockpit-devplan")`, { NEXT_PUBLIC_DEV_TOOLS: "1", WORKERS_CI: "1" });
    expect(ci.code).toBe(1);
    expect(ci.out).toContain("NEXT_PUBLIC_DEV_TOOLS=1 ist in einem Build zum Veröffentlichen gesetzt");
  });

  it("findet Stripe- und Webhook-Geheimnisse, auch im Testbuild", () => {
    expect(check(`const s="sk_live_abc";`).out).toContain("Geheimer Schlüssel im Browser-Code: app.js enthält „sk_live_…“.");
    expect(check(`const s="whsec_abc";`, { NEXT_PUBLIC_DEV_TOOLS: "1" }).code).toBe(1);
    expect(check(`const s="sb_secret_abc";`).code).toBe(1);
  });

  it("erkennt den service_role-Schlüssel am Inhalt, nicht am Namen", () => {
    const r = check(`const k="${jwt("service_role")}";`);
    expect(r.code).toBe(1);
    expect(r.out).toContain("Supabase service_role-Schlüssel im Browser-Code: app.js.");
  });

  it("erkennt einen privaten Signaturschlüssel, auch als eingesetzten String", () => {
    const priv = JSON.stringify({ ...PUB, d: "jpsQnnGQmL-YBIffH1136cspYG6-0iY7X1fCE9-E9LI" });
    expect(check(`const k=${JSON.stringify(priv)};`).out).toContain("Privater Signaturschlüssel im Browser-Code: app.js.");
    expect(check(`const k=${JSON.stringify(JSON.stringify(PUB))};`).code).toBe(0);
  });

  it("verlangt mit Tarifen vom Server alle öffentlichen Werte und nur den öffentlichen Schlüssel", () => {
    expect(check("", SERVER).code).toBe(0);
    const missing = check("", { NEXT_PUBLIC_PLAN_SOURCE: "server" });
    expect(missing.out).toContain(
      "Für NEXT_PUBLIC_PLAN_SOURCE=server fehlen: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY, NEXT_PUBLIC_LEGAL_BASE.",
    );
    expect(check("", { ...SERVER, NEXT_PUBLIC_LEGAL_BASE: "http://example.de" }).out).toContain("NEXT_PUBLIC_LEGAL_BASE muss eine https-Adresse sein");
    const priv = check("", { ...SERVER, NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY: JSON.stringify({ ...PUB, d: "geheim" }) });
    expect(priv.code).toBe(1);
    expect(priv.out).toContain("enthält den PRIVATEN Schlüssel");
    expect(check("", { ...SERVER, NEXT_PUBLIC_ENTITLEMENTS_PUBLIC_KEY: "kein json" }).out).toContain("ist kein JSON");
    expect(check("", { ...SERVER, NEXT_PUBLIC_DEV_TOOLS: "1" }).code).toBe(1);
  });
});
