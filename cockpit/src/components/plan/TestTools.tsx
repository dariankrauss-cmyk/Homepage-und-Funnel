"use client";

/**
 * Testmodus: einen Tarif simulieren und Seiten mit Beispieldaten ansehen, nur
 * in Entwicklung, Vorschau und Testbuild (NEXT_PUBLIC_DEV_TOOLS=1). Alles, was
 * ihn zeigt oder bedient, liegt in dieser Datei.
 *
 * Der Schalter ON steht hier bewusst noch einmal (wie DEV_TOOLS in
 * lib/plans/client.ts): Next setzt process.env.… beim Bauen in jede Datei
 * ein, einen importierten Wert aber nicht. Nur so fällt im Produktions-Build
 * auch die Oberfläche weg, nicht nur der Speicher. scripts/check-build.mjs
 * prüft das bei jedem Build.
 */
import Link from "next/link";
import { Card, Seg } from "@/components/ui";
import { addDays, daysBetween, todayStr, weekdayIndex, type DateStr } from "@/lib/domain/dates";
import type { DayStat, Kind, WebsiteData, WebsiteQuery } from "@/lib/domain/website";
import { testPlan } from "@/lib/plans/client";
import { PLANS, SELLABLE, type PlanId } from "@/lib/plans/config";
import type { SubscriptionStatus } from "@/lib/plans/entitlements";

const ON = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEV_TOOLS === "1";

const STATUS_NAMES: { v: SubscriptionStatus; name: string }[] = [
  { v: "active", name: "Aktiv" },
  { v: "trialing", name: "Probezeit" },
  { v: "past_due", name: "Zahlung offen" },
  { v: "canceled", name: "Gekündigt" },
  { v: "unpaid", name: "Unbezahlt" },
];

/**
 * Abo-Status beim Wechsel des simulierten Tarifs: FREE hat kein Abo, ein
 * bezahlter Tarif ohne Abo wäre wieder FREE. Ein gewählter Sonderfall (etwa
 * „Zahlung offen“) bleibt beim Wechsel zwischen bezahlten Tarifen erhalten.
 */
function simStatus(plan: PlanId, cur: SubscriptionStatus | undefined): SubscriptionStatus {
  if (plan === "free") return "none";
  return cur && cur !== "none" ? cur : "active";
}

function TestModeCardImpl() {
  const t = testPlan?.use() ?? null;
  if (!testPlan) return null;
  const set = testPlan.set;
  return (
    <Card title="Testmodus" sub="Nur in Entwicklung, Vorschau und Testbuild. Im veröffentlichten Cockpit gibt es diesen Bereich nicht." className="devtools">
      <div className="cb">
        <Seg<string>
          label="Tarif simulieren" value={t?.plan ?? "off"}
          options={[{ v: "off", name: "Aus" }, ...SELLABLE.map((p) => ({ v: p, name: PLANS[p].name }))]}
          onChange={(v) => set(v === "off" ? null : { plan: v as PlanId, status: simStatus(v as PlanId, t?.status) })}
        />
        {t && (
          <div className="set-row">
            <label className="set-l" htmlFor="dev-status">Abo-Status</label>
            <select id="dev-status" value={t.status} style={{ width: "auto" }} onChange={(e) => set({ ...t, status: e.target.value as SubscriptionStatus })}>
              {STATUS_NAMES.map((s) => <option key={s.v} value={s.v}>{s.name}</option>)}
            </select>
          </div>
        )}
        <p className="tiny muted">Simuliert nur, was du siehst. Es wird nichts bezahlt, kein Konto angelegt und nichts auf einem Server freigeschaltet.</p>
      </div>
    </Card>
  );
}

function TestBannerImpl({ plan }: { plan: PlanId }) {
  return (
    <div className="banner test" role="status">
      <b>Testmodus:</b> Tarif {PLANS[plan].name} wird simuliert, nichts ist bezahlt.
      {" "}<Link href="/cockpit/einstellungen#testmodus">Ändern</Link>
    </div>
  );
}

function simulate(plan: PlanId): string {
  testPlan?.set({ plan, status: "active" });
  return `Testmodus: ${PLANS[plan].name} wird jetzt simuliert. Es wurde nichts bezahlt.`;
}

// ---------- Website-Statistik mit Beispieldaten ----------

/** Ab diesem Tag „zählt“ die erfundene Website. */
const DEMO_FIRST: DateStr = "2025-06-02";

/** Bei jedem Aufruf dieselben Zahlen: Zufall mit dem Datum als Startwert (mulberry32). */
function seeded(day: DateStr): () => number {
  let a = 0;
  for (const ch of day) a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T extends string>(r: () => number, weights: [T, number][]): T {
  let x = r() * weights.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of weights) if ((x -= w) < 0) return v;
  return weights[weights.length - 1][0];
}

/** Montag bis Sonntag */
const WEEKDAY = [1.08, 1.12, 1.06, 1.02, 0.9, 0.7, 0.78];
const demoDays = new Map<DateStr, [Kind, string, number][]>();

/**
 * Zeilen eines Tages wie in der echten Tabelle (Art, Wert, Anzahl). Jeder
 * Besuch geht einzeln durch die Seiten, damit Summen, Trichter und Quellen
 * zusammenpassen: langsames Wachstum, Wochentage, Ferien und eine
 * Instagram-Kampagne im Herbst 2026.
 */
function demoDay(day: DateStr): [Kind, string, number][] {
  const hit = demoDays.get(day);
  if (hit) return hit;
  const r = seeded(day);
  const rows = new Map<string, number>();
  const add = (kind: Kind, key: string) => rows.set(`${kind} ${key}`, (rows.get(`${kind} ${key}`) ?? 0) + 1);
  const md = day.slice(5);
  const campaign = day >= "2026-10-05" && day <= "2026-11-22";
  const season = md >= "12-24" && md <= "12-26" ? 0.45 : md.startsWith("08") ? 0.85 : 1;
  const mean = (22 + daysBetween(DEMO_FIRST, day) * 0.045) * WEEKDAY[weekdayIndex(day)] * season * (campaign ? 1.4 : 1);
  const visits = Math.floor(mean * (0.8 + r() * 0.4) + r());
  for (let i = 0; i < visits; i++) {
    const source = pick(r, [
      ["google", 30], ["instagram", campaign ? 40 : 16], ["direkt", 17], ["facebook", 8], ["google-ads", 7],
      ["whatsapp", 5], ["bing", 3], ["linkedin", 3], ["youtube", 2], ["ecosia", 1],
    ]);
    const camp =
      source === "google-ads" ? "google-ads|finanz-check"
      : source === "instagram" && campaign && r() < 0.75 ? "instagram|herbst-termin"
      : source === "facebook" && r() < 0.4 ? "facebook|leitfaden"
      : null;
    const entry =
      camp === "google-ads|finanz-check" ? "/finanz-check/"
      : camp === "instagram|herbst-termin" ? "/termin/"
      : camp === "facebook|leitfaden" ? "/leitfaden/"
      : pick(r, [["/", 56], ["/termin/", 15], ["/leitfaden/", 11], ["/finanz-check/", 12], ["/impressum/", 4], ["/datenschutz/", 2]]);
    add("entry", entry);
    add("source", source);
    add("device", source === "instagram" ? pick(r, [["mobil", 90], ["desktop", 6], ["tablet", 4]]) : pick(r, [["mobil", 62], ["desktop", 33], ["tablet", 5]]));
    add("country", pick(r, [["DE", 90], ["AT", 5], ["CH", 4], ["NL", 1]]));
    if (camp) add("campaign", camp);
    const lead = (form: string) => {
      add("event", `${form}:anfrage`);
      if (camp) add("lead_campaign", camp);
    };
    const leitfadenDanke = () => {
      add("view", "/leitfaden/danke/");
      if (r() < 0.22) {
        add("event", "danke:termin");
        add("view", "/termin/");
      }
    };
    const funnel = (page: string) => {
      add("view", page);
      if (page === "/termin/" && r() < 0.42) {
        add("event", "termin:start");
        if (r() < 0.38) {
          lead("termin");
          add("view", "/termin/danke/");
          if (r() < 0.62) add("event", "termin:kalender");
        }
      } else if (page === "/leitfaden/" && r() < 0.36) {
        add("event", "leitfaden:start");
        if (r() < 0.55) {
          lead("leitfaden");
          leitfadenDanke();
        }
      } else if (page === "/finanz-check/") {
        for (const [q, p] of [[1, 0.72], [2, 0.9], [3, 0.93], [4, 0.94], [5, 0.95]] as const) {
          if (r() >= p) return;
          add("event", `finanz-check:frage${q}`);
        }
        if (r() < 0.32) {
          add("event", "finanz-check:start");
          if (r() < 0.6) {
            lead("finanz-check");
            leitfadenDanke();
          }
        }
      }
    };
    if (entry === "/") {
      add("view", "/");
      if (r() < 0.09) add("event", "video:ton");
      if (r() < 0.025) add("event", "kontakt:whatsapp");
      if (r() < 0.012) add("event", "kontakt:email");
      if (r() < 0.46) funnel(pick(r, [["/termin/", 40], ["/leitfaden/", 30], ["/finanz-check/", 30]]));
      else if (r() < 0.08) add("view", pick(r, [["/impressum/", 1], ["/datenschutz/", 1]]));
    } else if (entry === "/impressum/" || entry === "/datenschutz/") {
      add("view", entry);
    } else {
      funnel(entry);
    }
  }
  const out = [...rows].map(([k, n]): [Kind, string, number] => {
    const at = k.indexOf(" ");
    return [k.slice(0, at) as Kind, k.slice(at + 1), n];
  });
  demoDays.set(day, out);
  return out;
}

/** Antwortet wie GET /api/admin/website, nur mit erfundenen Zahlen. */
function demoWebsite(q: WebsiteQuery, today: DateStr): WebsiteData {
  const since = q.since ?? q.from;
  const days: Record<DateStr, DayStat> = {};
  const totals: WebsiteData["totals"] = {};
  const end = q.to < today ? q.to : today;
  for (let d = since > DEMO_FIRST ? since : DEMO_FIRST; d <= end; d = addDays(d, 1)) {
    const rows = demoDay(d);
    if (!rows.length) continue;
    const s: DayStat = { v: 0, e: 0, l: 0, k: 0 };
    for (const [kind, key, n] of rows) {
      if (kind === "view") s.v += n;
      else if (kind === "entry") s.e += n;
      else if (kind === "event") {
        if (key.endsWith(":anfrage")) s.l += n;
        if (key === "termin:kalender") s.k += n;
      }
      if (d >= q.from) {
        const t = (totals[kind] ??= {});
        t[key] = (t[key] ?? 0) + n;
      }
    }
    days[d] = s;
  }
  return { from: q.from, to: q.to, since, first: DEMO_FIRST <= today ? DEMO_FIRST : null, days, totals };
}

function WebsiteDemoButtonImpl({ onClick }: { onClick: () => void }) {
  return (
    <div className="ws-demo">
      <button type="button" className="btn sec" onClick={onClick}>Mit Beispieldaten ansehen</button>
      <p className="tiny muted">Testmodus: zeigt erfundene Zahlen, damit du die Seite ausprobieren kannst. Im veröffentlichten Cockpit gibt es diesen Knopf nicht.</p>
    </div>
  );
}

function WebsiteDemoBannerImpl({ onClose }: { onClose: () => void }) {
  return (
    <div className="banner test ws-demo-banner" role="status">
      <b>Testmodus:</b> erfundene Beispieldaten, keine echten Besuche. Sie entstehen in deinem Browser und werden nirgends gespeichert.
      {" "}<button type="button" className="linkbtn" onClick={onClose}>Beispieldaten ausblenden</button>
    </div>
  );
}

/** Abschnitt in den Einstellungen. Im veröffentlichten Build null, wie alles hier. */
export const TEST_SECTION = ON ? { id: "testmodus", name: "Testmodus" } : null;
export const TestModeCard = ON ? TestModeCardImpl : null;
/** Hinweis über allen Seiten, solange ein Tarif simuliert wird. */
export const TestBanner = ON ? TestBannerImpl : null;
/** Tarif auf der Tarifseite sofort simulieren statt kaufen; liefert den Hinweistext. */
export const simulatePlan = ON ? simulate : null;
/** Seiten mit Beispieldaten (etwa „Website“) stehen im Testmodus auch ohne Admin in der Navigation. */
export const SHOW_DEMO_PAGES = ON;
/** Erfundene Website-Statistik zum Ausprobieren, wie vom Server geliefert. */
export const websiteDemo = ON ? (q: WebsiteQuery): Promise<WebsiteData> => Promise.resolve(demoWebsite(q, todayStr())) : null;
export const WebsiteDemoButton = ON ? WebsiteDemoButtonImpl : null;
/** Hinweis über der Website-Statistik, solange Beispieldaten zu sehen sind. */
export const WebsiteDemoBanner = ON ? WebsiteDemoBannerImpl : null;
