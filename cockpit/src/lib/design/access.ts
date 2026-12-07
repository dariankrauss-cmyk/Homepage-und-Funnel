/**
 * Welche Farbwelten ein Tarif wählen kann. Die aktive Farbwelt bleibt nach
 * einem Downgrade bestehen; gesperrt ist nur der Wechsel zu weiteren.
 */
import { FREE_PALETTES } from "../plans/config";
import { hasFeature, type Entitlements } from "../plans/entitlements";
import { PALETTES, type PaletteId } from "./themes";

export function allowedPalettes(ent: Entitlements): Set<PaletteId> {
  const limit = ent.limits.themes;
  const order: PaletteId[] = [...FREE_PALETTES, ...PALETTES.map((p) => p.id).filter((id) => !(FREE_PALETTES as readonly string[]).includes(id))];
  const out = new Set<PaletteId>(limit === null ? order : order.slice(0, limit));
  if (hasFeature(ent, "themes.custom")) out.add("custom");
  return out;
}
