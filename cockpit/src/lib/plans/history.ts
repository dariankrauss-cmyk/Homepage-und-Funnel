/**
 * Verlaufsgrenze: Wie weit Auswertungen zurückreichen. Gespeichert wird
 * alles, angezeigt nur das Fenster des Tarifs. Nach einem Upgrade ist der
 * ganze Verlauf sofort wieder sichtbar.
 */
import { addDays, type DateStr } from "../domain/dates";
import type { Entitlements } from "./entitlements";

/** Erster sichtbarer Tag, oder null ohne Grenze. */
export function historyFrom(ent: Entitlements, today: DateStr): DateStr | null {
  const days = ent.limits.historyDays;
  return days === null ? null : addDays(today, -(days - 1));
}

/** Datumsliste auf das sichtbare Fenster kürzen. */
export function clampDates(dates: readonly DateStr[], from: DateStr | null): DateStr[] {
  return from ? dates.filter((d) => d >= from) : [...dates];
}
