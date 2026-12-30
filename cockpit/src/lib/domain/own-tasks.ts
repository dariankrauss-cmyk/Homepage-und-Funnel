/**
 * Eigene Felder in der Tagesplanung. Unter „Gesundheit“ und „Entwicklung“
 * legt jede Person direkt in der Planung eigene Felder an: mit eigenem Namen
 * und auf Wunsch mit Tagesziel, dann wird hochgezählt statt abgehakt.
 *
 * Ein eigenes Feld ist eine gewöhnliche Aufgabe (tasks.ts). Es gilt ab heute,
 * zählt ab heute zu den Tageszielen und lässt sich unter „Aufgaben verwalten“
 * umbenennen, ändern oder archivieren. Vergangene Tage bleiben, wie sie waren.
 *
 * Gibt es eine archivierte Aufgabe mit demselben Namen, kommt sie zurück,
 * statt dass eine zweite entsteht. So bleibt ihr Verlauf an einer Stelle.
 */
import { CATEGORIES, CHANNELS, type CategoryId } from "./catalog";
import type { Task } from "./tasks";

export type OwnCategory = Extract<CategoryId, "gesundheit" | "entwicklung">;
export const OWN_CATEGORIES: readonly OwnCategory[] = ["gesundheit", "entwicklung"];
export const isOwnCategory = (c: string): c is OwnCategory => (OWN_CATEGORIES as readonly string[]).includes(c);

/** name: Zeichen je Name; target: höchstes Tagesziel */
export const OWN_TASK_LIMITS = { name: 40, target: 99 } as const;

/** Vorschläge je Bereich; ein Tipp legt das Feld an. */
export const OWN_TASK_SUGGESTIONS: Record<OwnCategory, readonly string[]> = {
  gesundheit: ["Meditation", "Spaziergang", "Wasser trinken", "Dehnen", "Früh ins Bett"],
  entwicklung: ["Lesen", "Sprache lernen", "Podcast", "Journaling", "Online-Kurs"],
};

export const OWN_TASK_EXAMPLE: Record<OwnCategory, string> = { gesundheit: "Meditation", entwicklung: "Lesen" };

/** Ein Name: eine Zeile, Leerraum zusammengefasst, Länge begrenzt. */
export const cleanTaskName = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, OWN_TASK_LIMITS.name) : "";

/** Tagesziel aus einer Eingabe: ganze Zahl von 1 bis 99, sonst 1. */
export function cleanTarget(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(OWN_TASK_LIMITS.target, Math.max(1, n)) : 1;
}

const same = (a: string, b: string) => a.toLocaleLowerCase("de") === b.toLocaleLowerCase("de");
const CHANNEL_IDS = new Set<string>(CHANNELS.map((c) => c.id));

/** Aktive Aufgabe mit diesem Namen, gleich in welchem Bereich. Groß- und Kleinschreibung zählt nicht. */
export function activeTaskNamed(list: readonly Task[], name: string): Task | undefined {
  const n = cleanTaskName(name);
  return n ? list.find((t) => !t.archived && same(t.name, n)) : undefined;
}

/** Hinweis bei einem Namen, den schon eine aktive Aufgabe trägt. */
export const takenHint = (t: Task): string => `„${t.name}“ steht schon unter ${CATEGORIES[t.category].name}.`;

/** Vorschläge, deren Namen noch frei sind. */
export const freeSuggestions = (list: readonly Task[], category: OwnCategory): string[] =>
  OWN_TASK_SUGGESTIONS[category].filter((n) => !activeTaskNamed(list, n));

/** Kennung für eine neue Aufgabe. Zufällig, damit sich zwei Aufgaben nie ihre Zähler teilen. */
export const newTaskId = (): string => `t${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

export interface OwnTaskInput {
  name: string;
  category: OwnCategory;
  /** 1: einmal am Tag abhaken; mehr: bis zu diesem Ziel hochzählen */
  target?: number;
}

export type OwnTaskResult =
  | { ok: true; next: Task[]; id: string; name: string; revived: boolean }
  | { ok: false; reason: "empty" }
  | { ok: false; reason: "taken"; existing: Task };

/**
 * Legt ein eigenes Feld an oder holt eine archivierte Aufgabe gleichen Namens
 * zurück. `list` ist die heute gültige Liste samt archivierter Aufgaben
 * (currentTaskList); die neue Liste geht an reviseTasks und gilt ab heute.
 * Archivierte Akquise-Kanäle kommen so nicht zurück: Sie hängen an der
 * Kanalauswertung und gehören nicht unter Gesundheit oder Entwicklung.
 */
export function withOwnTask(list: readonly Task[], input: OwnTaskInput, newId: string): OwnTaskResult {
  const name = cleanTaskName(input.name);
  if (!name) return { ok: false, reason: "empty" };
  const existing = activeTaskNamed(list, name);
  if (existing) return { ok: false, reason: "taken", existing };
  const target = cleanTarget(input.target ?? 1);
  const shape = { name, kind: target > 1 ? "count" : "check", target, category: input.category, area: "personal", archived: false } as const;
  const old = list.find((t) => t.archived && same(t.name, name) && !CHANNEL_IDS.has(t.id));
  if (old) {
    return { ok: true, id: old.id, name, revived: true, next: list.map((t) => (t.id === old.id ? { ...t, ...shape } : t)) };
  }
  return { ok: true, id: newId, name, revived: false, next: [...list, { id: newId, weight: 1, ...shape }] };
}
