/**
 * Welche Farbwelten ein Tarif wählen kann. Die aktive Farbwelt bleibt nach
 * einem Downgrade bestehen; gesperrt ist nur der Wechsel zu weiteren.
 */
import { FREE_PALETTES, SELLABLE, planLimits, type PlanId } from "../plans/config";
import { getUpgradePlan, hasFeature, type Entitlements } from "../plans/entitlements";
import { PALETTES, type PaletteId } from "./themes";

/** Reihenfolge, in der ein begrenzter Tarif Farbwelten bekommt. */
const ORDER: PaletteId[] = [
  ...FREE_PALETTES,
  ...PALETTES.map((p) => p.id).filter((id) => !(FREE_PALETTES as readonly string[]).includes(id)),
];

export function allowedPalettes(ent: Entitlements): Set<PaletteId> {
  const limit = ent.limits.themes;
  const out = new Set<PaletteId>(limit === null ? ORDER : ORDER.slice(0, limit));
  if (hasFeature(ent, "themes.custom")) out.add("custom");
  return out;
}

/** Kleinster buchbarer Tarif, der diese Farbwelt freigibt; aus der Tarif-Konfiguration gerechnet. */
export function paletteUpgrade(id: PaletteId): PlanId | null {
  if (id === "custom") return getUpgradePlan("themes.custom");
  const i = ORDER.indexOf(id);
  return SELLABLE.find((p) => {
    const l = planLimits(p).themes;
    return l === null || i < l;
  }) ?? null;
}
