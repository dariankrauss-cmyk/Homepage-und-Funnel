"use client";

/**
 * Testmodus: einen Tarif simulieren, nur in Entwicklung, Vorschau und
 * Testbuild (NEXT_PUBLIC_DEV_TOOLS=1). Alles, was ihn zeigt oder bedient,
 * liegt in dieser Datei.
 *
 * Der Schalter ON steht hier bewusst noch einmal (wie DEV_TOOLS in
 * lib/plans/client.ts): Next setzt process.env.… beim Bauen in jede Datei
 * ein, einen importierten Wert aber nicht. Nur so fällt im Produktions-Build
 * auch die Oberfläche weg, nicht nur der Speicher. scripts/check-build.mjs
 * prüft das bei jedem Build.
 */
import Link from "next/link";
import { Card, Seg } from "@/components/ui";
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

/** Abschnitt in den Einstellungen. Im veröffentlichten Build null, wie alles hier. */
export const TEST_SECTION = ON ? { id: "testmodus", name: "Testmodus" } : null;
export const TestModeCard = ON ? TestModeCardImpl : null;
/** Hinweis über allen Seiten, solange ein Tarif simuliert wird. */
export const TestBanner = ON ? TestBannerImpl : null;
/** Tarif auf der Tarifseite sofort simulieren statt kaufen; liefert den Hinweistext. */
export const simulatePlan = ON ? simulate : null;
