/**
 * Welche Erkenntnis zu welcher Tariffunktion gehört, an einer Stelle für alle
 * Seiten. Die Rechnung (lib/domain/smart.ts) kennt keine Tarife; Seiten geben
 * ihr diese Zuordnung als Filter mit (siehe useInsightAccess in plan/Gate).
 */
import type { InsightKind, SmartInsight } from "../domain/smart";
import type { Feature } from "./config";

export const INSIGHT_FEATURE: Record<InsightKind, Feature> = {
  // Hinweise: Tagesbriefing mit drei Prioritäten und erkannten Trends
  action: "insights.basic",
  trend: "insights.basic",
  // Tiefe Analysen: Stärken, Schwächen und Potenziale
  potential: "insights.advanced",
  bottleneck: "insights.advanced",
  strength: "insights.advanced",
  weakness: "insights.advanced",
  // Prognosen: Hochrechnung aufs Monatsende
  goal: "forecasting",
  // Einfache Hinweise aus den eigenen Zählern gehören zum Dashboard
  hint: "dashboard.basic",
};

/** Das nötige Tempo fürs Monatsziel ist eine Rechnung des Zielrechners. */
export function insightFeature(i: Pick<SmartInsight, "id" | "kind">): Feature {
  return i.id === "action-tempo" ? "goal.simulator" : INSIGHT_FEATURE[i.kind];
}
