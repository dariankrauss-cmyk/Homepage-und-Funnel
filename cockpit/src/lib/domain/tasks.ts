/**
 * Aufgaben und ihre Fassungen.
 *
 * Aufgaben werden nie überschrieben, sondern mit neuem validFrom fortgeschrieben.
 * Die Bewertung eines Tages nimmt die Fassung, die an diesem Tag galt.
 * Ändert jemand heute ein Tagessoll von 10 auf 5, bleibt der vergangene Monat
 * bei seinen alten Prozentwerten (Fehler 5 im Briefing).
 *
 * Damit das hält, braucht jede Aufgabe einen Ausgangsstand für die Zeit vor der
 * ersten Änderung. Beim Anlegen eines Kontos bekommen alle Aufgaben deshalb
 * validFrom = BASE_DATE. Genau dieser Ausgangsstand fehlte im Prototyp anfangs.
 */
import type { AreaId, CategoryId, TaskKind } from "./catalog";
import type { DateStr } from "./dates";

export const BASE_DATE: DateStr = "1900-01-01";

export interface Task {
  id: string;
  name: string;
  kind: TaskKind;
  /** Tagessoll. Bei "check" immer 1. */
  target: number;
  category: CategoryId;
  area: AreaId;
  /** 1 normal, 2 wichtig, 3 sehr wichtig */
  weight: number;
  archived: boolean;
}

export interface TaskVersion extends Task {
  validFrom: DateStr;
  position: number;
}

type TaskSeed = Omit<Task, "archived">;

/**
 * Die zehn Aufgaben des Prototyps in ihrer ursprünglichen Reihenfolge.
 * Nur für den Import alter Sicherungen: ältere Formate speichern Zähler als
 * Liste, deren Position auf genau diese Aufgaben zeigt. Nicht ändern.
 */
export const LEGACY_TASKS: readonly TaskSeed[] = [
  { id: "gym", name: "Gym + Sauna", target: 1, kind: "check", category: "gesundheit", area: "personal", weight: 1 },
  { id: "calls", name: "PraeLux Calls", target: 3, kind: "count", category: "business", area: "input", weight: 2 },
  { id: "morgen", name: "Morgenroutine", target: 1, kind: "check", category: "routine", area: "personal", weight: 1 },
  { id: "abend", name: "Abendroutine", target: 1, kind: "check", category: "routine", area: "personal", weight: 1 },
  { id: "kurs", name: "Kurs + Agency Entwicklung", target: 1, kind: "check", category: "entwicklung", area: "personal", weight: 1 },
  { id: "online", name: "Online-Akquise", target: 10, kind: "count", category: "business", area: "input", weight: 2 },
  { id: "offline", name: "Offline-Akquise", target: 5, kind: "count", category: "business", area: "input", weight: 2 },
  { id: "ttv", name: "TTV", target: 2, kind: "count", category: "business", area: "input", weight: 2 },
  { id: "glaub", name: "Glaubenssätze", target: 1, kind: "check", category: "entwicklung", area: "personal", weight: 1 },
  { id: "abschluss", name: "Tagesabschluss & Reflexion", target: 1, kind: "check", category: "routine", area: "personal", weight: 1 },
];

/**
 * Startaufgaben für ein neues Konto. Die Kennungen der Akquise-Aufgaben
 * (online, offline, ttv, calls) sind zugleich die Kanäle der Kanalauswertung.
 */
export const DEFAULT_TASKS: readonly Task[] = [
  { id: "online", name: "Online-Akquise", target: 10, kind: "count", category: "business", area: "input", weight: 2, archived: false },
  { id: "offline", name: "Offline-Akquise", target: 5, kind: "count", category: "business", area: "input", weight: 2, archived: false },
  { id: "ttv", name: "TTV", target: 2, kind: "count", category: "business", area: "input", weight: 2, archived: false },
  { id: "calls", name: "Calls", target: 3, kind: "count", category: "business", area: "input", weight: 2, archived: false },
  { id: "sport", name: "Sport", target: 1, kind: "check", category: "gesundheit", area: "personal", weight: 1, archived: false },
  { id: "morgen", name: "Morgenroutine", target: 1, kind: "check", category: "routine", area: "personal", weight: 1, archived: false },
  { id: "abschluss", name: "Tagesabschluss & Reflexion", target: 1, kind: "check", category: "routine", area: "personal", weight: 1, archived: false },
  { id: "lernen", name: "Weiterbildung", target: 1, kind: "check", category: "entwicklung", area: "personal", weight: 1, archived: false },
];

const CATS: CategoryId[] = ["business", "gesundheit", "entwicklung", "routine"];
const AREA_IDS: AreaId[] = ["input", "output", "personal"];

/** Tagessoll, das tatsächlich zählt. */
export const targetOf = (t: Pick<Task, "kind" | "target">): number => (t.kind === "check" ? 1 : Math.max(1, t.target));

/**
 * Macht aus einem beliebigen Eintrag (auch aus alten Sicherungen) eine gültige
 * Aufgabe. Fehlende Felder kommen aus der Prototyp-Aufgabe an gleicher Stelle.
 * Versteht die Kurzschlüssel des Prototyps (n, s, k, cat, w, arch).
 */
export function normalizeTask(raw: unknown, index: number): Task {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d: Partial<TaskSeed> = LEGACY_TASKS[index] ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const id = str(t.id) ?? d.id ?? `t${index}`;
  const name = str(t.name) ?? str(t.n) ?? d.name ?? `Aufgabe ${index + 1}`;
  const rawTarget = t.target ?? t.s;
  let target = Math.max(1, Math.round(Number(rawTarget ?? d.target) || 1));
  let kind = (t.kind ?? t.k) as TaskKind | undefined;
  if (kind !== "check" && kind !== "count") {
    kind = rawTarget == null && d.kind ? d.kind : target > 1 ? "count" : "check";
  }
  if (kind === "check") target = 1;
  const cat = (t.category ?? t.cat) as CategoryId;
  const area = (t.area) as AreaId;
  const weight = Math.min(3, Math.max(1, Math.round(Number(t.weight ?? t.w) || d.weight || 1)));
  return {
    id,
    name,
    kind,
    target,
    category: CATS.includes(cat) ? cat : d.category ?? "business",
    area: AREA_IDS.includes(area) ? area : d.area ?? "input",
    weight,
    archived: Boolean(t.archived ?? t.arch),
  };
}

const sameTask = (a: Task, b: Task) =>
  a.name === b.name && a.kind === b.kind && a.target === b.target && a.category === b.category &&
  a.area === b.area && a.weight === b.weight && a.archived === b.archived;

const stripVersion = (v: TaskVersion): Task => ({
  id: v.id, name: v.name, kind: v.kind, target: v.target, category: v.category,
  area: v.area, weight: v.weight, archived: v.archived,
});

/** Erste Fassung eines neuen Kontos: alles gilt ab BASE_DATE. */
export function initialVersions(tasks: readonly Task[]): TaskVersion[] {
  return tasks.map((t, i) => ({ ...t, validFrom: BASE_DATE, position: i }));
}

/** Fassung je Aufgabe, die am Tag `date` galt, in Anzeige-Reihenfolge. Archivierte inklusive. */
export function tasksOnAll(versions: readonly TaskVersion[], date: DateStr): TaskVersion[] {
  const best = new Map<string, TaskVersion>();
  for (const v of versions) {
    if (v.validFrom > date) continue;
    const cur = best.get(v.id);
    if (!cur || v.validFrom > cur.validFrom) best.set(v.id, v);
  }
  return [...best.values()].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

/** Aktive Aufgaben eines Tages: das, woran der Tag gemessen wird. */
export function tasksOn(versions: readonly TaskVersion[], date: DateStr): Task[] {
  return tasksOnAll(versions, date).filter((t) => !t.archived).map(stripVersion);
}

/** Die heute gültige Liste inklusive archivierter Aufgaben, zum Bearbeiten. */
export function currentTaskList(versions: readonly TaskVersion[], today: DateStr): Task[] {
  return tasksOnAll(versions, today).map(stripVersion);
}

/**
 * Schreibt eine bearbeitete Aufgabenliste fort. Nur geänderte Aufgaben bekommen
 * eine neue Fassung mit validFrom = today; eine Fassung von heute wird ersetzt.
 * Vergangene Fassungen bleiben unangetastet. Aufgaben, die in der neuen Liste
 * fehlen, werden ab heute archiviert, nie gelöscht.
 */
export function reviseTasks(versions: readonly TaskVersion[], next: readonly Task[], today: DateStr): TaskVersion[] {
  if (!versions.length) {
    // Noch nie gespeichert: der erste Stand ist zugleich der Ausgangsstand.
    return initialVersions(next);
  }
  const out = [...versions];
  const current = new Map(tasksOnAll(versions, today).map((v) => [v.id, v]));
  const upsert = (v: TaskVersion) => {
    const i = out.findIndex((x) => x.id === v.id && x.validFrom === v.validFrom);
    if (i >= 0) out[i] = v;
    else out.push(v);
  };
  next.forEach((t, position) => {
    const cur = current.get(t.id);
    const target = t.kind === "check" ? 1 : Math.max(1, Math.round(t.target));
    const clean: Task = { ...t, target, weight: Math.min(3, Math.max(1, Math.round(t.weight))) };
    if (cur && sameTask(stripVersion(cur), clean) && cur.position === position) return;
    upsert({ ...clean, validFrom: today, position });
  });
  const keep = new Set(next.map((t) => t.id));
  for (const cur of current.values()) {
    if (!keep.has(cur.id) && !cur.archived) upsert({ ...cur, archived: true, validFrom: today });
  }
  return out;
}

/**
 * Wandelt die Fassungen des Prototyps ("YYYY-MM-DD" -> komplette Liste) in
 * Fassungen je Aufgabe um. Ohne Fassungen gilt die aktuelle Liste ab BASE_DATE.
 */
export function versionsFromSnapshots(
  snapshots: Record<string, unknown[]> | undefined,
  currentTasks: Task[],
): TaskVersion[] {
  const dates = Object.keys(snapshots ?? {}).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!dates.length) return initialVersions(currentTasks);
  const out: TaskVersion[] = [];
  const last = new Map<string, TaskVersion>();
  dates.forEach((date, di) => {
    // Die früheste Fassung gilt für alles davor (so rechnete der Prototyp).
    const validFrom = di === 0 ? BASE_DATE : date;
    const list = (snapshots![date] ?? []).map((raw, i) => normalizeTask(raw, i));
    const seen = new Set<string>();
    list.forEach((t, position) => {
      seen.add(t.id);
      const prev = last.get(t.id);
      if (prev && sameTask(stripVersion(prev), t) && prev.position === position) return;
      const v = { ...t, validFrom, position };
      out.push(v);
      last.set(t.id, v);
    });
    for (const [id, prev] of last) {
      if (!seen.has(id) && !prev.archived) {
        const v = { ...prev, archived: true, validFrom };
        out.push(v);
        last.set(id, v);
      }
    }
  });
  return out;
}
