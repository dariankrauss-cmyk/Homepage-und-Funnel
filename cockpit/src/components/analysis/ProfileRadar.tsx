"use client";

import type { ProfileAxis } from "@/lib/domain/analysis";
import { Radar } from "../charts";
import { Empty } from "../ui";

/** Bereiche mit einem Wert im Zeitraum oder im Vorzeitraum. */
const withValue = (axes: ProfileAxis[]) => axes.filter((a) => a.cur != null || a.prev != null);

/**
 * Ob sich ein Netz zeichnen lässt: „few“ unter drei Bereichen mit Wert,
 * „empty“, solange alles bei 0 steht, sonst „ok“. Die Legende gehört nur
 * neben ein gezeichnetes Netz.
 */
export function profileState(axes: ProfileAxis[]): "few" | "empty" | "ok" {
  const shown = withValue(axes);
  if (shown.length < 3) return "few";
  return shown.some((a) => (a.cur ?? 0) > 0 || (a.prev ?? 0) > 0) ? "ok" : "empty";
}

/**
 * Leistungsprofil als Netz: Zeitraum gegen Vorzeitraum. Bereiche ohne Aufgaben
 * und ohne Monatsziele fallen weg, statt als 0 % zu erscheinen. Für ein Netz
 * braucht es mindestens drei Bereiche.
 */
export function ProfileRadar({ axes, label }: { axes: ProfileAxis[]; label?: string }) {
  const state = profileState(axes);
  if (state === "few") {
    return (
      <Empty title="Zu wenig Bereiche für ein Profil">
        Ein Profil braucht mindestens drei Bereiche mit Aufgaben oder Monatszielen. Lege Aufgaben in mehreren Kategorien an oder setze Monatsziele.
      </Empty>
    );
  }
  if (state === "empty") {
    return <Empty title="Noch kein Profil">Sobald Aufgaben erledigt sind, siehst du hier deine Leistungsbereiche.</Empty>;
  }
  const shown = withValue(axes);
  return (
    <Radar
      label={label}
      axes={shown.map((a) => a.label)}
      series={[
        { label: "Vorzeitraum", vals: shown.map((a) => a.prev), color: "var(--faint)", fill: 0.05, dash: "4 4" },
        { label: "Zeitraum", vals: shown.map((a) => a.cur), color: "var(--s2)", fill: 0.18 },
      ]}
    />
  );
}
