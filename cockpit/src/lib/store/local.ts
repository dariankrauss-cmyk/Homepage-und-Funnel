/**
 * Datenhaltung auf dem Gerät.
 *
 * Bis die Anmeldung steht (M1), liegen alle Daten im Browser. Das ist kein
 * Provisorium, sondern die erste Hälfte des Abgleichs aus M3: Jede Eingabe
 * wird sofort lokal gespeichert und mit Zeitstempel und Geräte-Kennung in die
 * Warteschlange (outbox) gestellt. Der Server-Abgleich arbeitet diese später
 * ab und hält sich dabei an mergeRemote().
 *
 * Regeln aus dem Briefing:
 * - Die Bedienung funktioniert immer. Scheitert das Speichern, bleibt die
 *   Eingabe im Speicher und es gibt einen Hinweis, nie eine gesperrte
 *   Oberfläche (Fehler 3).
 * - Jede Änderung liest vorher den neuesten Stand, damit zwei offene Tabs
 *   sich nicht gegenseitig Eingaben überschreiben (Fehler 1 im Kleinen).
 */
import type { ChannelId } from "../domain/catalog";
import { emptyDataset, mergeBackup, readBackup, withLegacyResponses, writeBackup, type Dataset } from "../domain/backup";
import {
  isClosingId, newClosingId, normalizeClosing, renamedExtra, revivable, withClosingName, withExtraField, withoutExtra,
  type ClosingField, type ClosingKey,
} from "../domain/closing";
import type { DateStr } from "../domain/dates";
import type { DayRecord } from "../domain/performance";
import { normalizeProfile, withField, withPermits, type ProfileFieldId } from "../domain/profile";
import { normalizeMisc, withMiscField, withMiscTitle, withoutMiscField, type MiscField } from "../domain/misc";
import { EMPTY_GOAL, type Goal } from "../domain/quotas";
import { newTaskId, withOwnTask, type OwnTaskInput } from "../domain/own-tasks";
import { DEFAULT_TASKS, currentTaskList, initialVersions, reviseTasks, targetOf, tasksOnAll, type Task, type TaskVersion } from "../domain/tasks";

export const STORAGE_KEY = "cockpit-v1";

export interface SyncStamp {
  updatedAt: number;
  deviceId: string;
}

export interface LocalState {
  schema: 1;
  deviceId: string;
  data: Dataset;
  /** Zeitstempel je Datensatz, Schlüssel z. B. "day:2026-12-06", "tasks". */
  stamps: Record<string, SyncStamp>;
  /** Noch nicht mit dem Server abgeglichene Datensätze. */
  outbox: string[];
  /** Erledigte einmalige Umstellungen der gespeicherten Daten (siehe MIGRATIONS). */
  migrated?: string[];
}

/**
 * Einmalige Umstellungen. "npl-responses": Rückmeldungen aus dem Verlauf der
 * früheren Namensliste gehen in die Tageswerte über (backup.ts).
 */
const MIGRATIONS = ["npl-responses"] as const;

export interface StoreSnapshot {
  state: LocalState;
  /** true, wenn der Browser das Speichern verweigert hat. */
  saveFailed: boolean;
}

type Listener = () => void;

const listeners = new Set<Listener>();
let snapshot: StoreSnapshot | null = null;

function freshState(): LocalState {
  const data = emptyDataset();
  data.versions = initialVersions(DEFAULT_TASKS);
  return { schema: 1, deviceId: globalThis.crypto.randomUUID(), data, stamps: {}, outbox: [], migrated: [...MIGRATIONS] };
}

/**
 * Führt ausstehende Umstellungen aus. Geänderte Tage werden gestempelt und
 * für den Abgleich vorgemerkt, wie jede andere Änderung auch.
 */
function migrate(state: LocalState): { state: LocalState; changed: boolean } {
  const done = new Set(state.migrated ?? []);
  if (MIGRATIONS.every((m) => done.has(m))) return { state, changed: false };
  const days = withLegacyResponses(state.data.days, state.data.contacts);
  const touched = Object.keys(days).filter((d) => days[d] !== state.data.days[d]).map((d) => `day:${d}`);
  const now = Date.now();
  const stamps = { ...state.stamps };
  for (const k of touched) stamps[k] = { updatedAt: now, deviceId: state.deviceId };
  return {
    state: {
      ...state, data: { ...state.data, days }, stamps,
      outbox: [...new Set([...state.outbox, ...touched])], migrated: [...MIGRATIONS],
    },
    changed: true,
  };
}

function readStorage(): LocalState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as LocalState;
    if (o?.schema !== 1 || !o.data) return null;
    const read: LocalState = {
      schema: 1,
      deviceId: o.deviceId || globalThis.crypto.randomUUID(),
      data: {
        ...emptyDataset(), ...o.data,
        profile: normalizeProfile(o.data.profile), misc: normalizeMisc(o.data.misc), closing: normalizeClosing(o.data.closing),
      },
      stamps: o.stamps ?? {},
      outbox: Array.isArray(o.outbox) ? o.outbox : [],
      migrated: Array.isArray(o.migrated) ? o.migrated.filter((m): m is string => typeof m === "string") : [],
    };
    const m = migrate(read);
    if (m.changed) writeStorage(m.state);
    return m.state;
  } catch {
    return null;
  }
}

function writeStorage(state: LocalState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function emit() {
  for (const l of listeners) l();
}

function load(): StoreSnapshot {
  const stored = readStorage();
  if (stored) return { state: stored, saveFailed: false };
  const state = freshState();
  return { state, saveFailed: !writeStorage(state) };
}

export function getSnapshot(): StoreSnapshot | null {
  if (typeof window === "undefined") return null;
  if (!snapshot) snapshot = load();
  return snapshot;
}

export const getServerSnapshot = (): StoreSnapshot | null => null;

/** Änderungen aus anderen Tabs übernehmen. Eine Funktion für alle, damit das Abmelden sie sicher entfernt. */
function onStorage(e: StorageEvent) {
  if (e.key !== STORAGE_KEY) return;
  // Hat dieser Tab ungespeicherte Eingaben, verdrängt ein fremder Stand sie nicht (Fehler 1).
  if (snapshot?.saveFailed) return;
  const next = readStorage();
  if (next) {
    snapshot = { state: next, saveFailed: false };
    emit();
  }
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

/**
 * Wendet eine Änderung auf den neuesten gespeicherten Stand an, stempelt die
 * betroffenen Datensätze und speichert. Scheitert das Speichern, gilt die
 * Änderung trotzdem im Speicher dieser Sitzung.
 */
function update(keys: string[] | ((next: Dataset) => string[]), fn: (data: Dataset) => Dataset) {
  // Ist das letzte Speichern gescheitert, ist der Speicher dieser Sitzung neuer
  // als der Browser-Speicher. Dann zählt er, sonst gingen Eingaben verloren.
  const mem = getSnapshot();
  const base = (mem?.saveFailed ? mem.state : readStorage()) ?? mem?.state ?? freshState();
  const data = fn(base.data);
  const touched = typeof keys === "function" ? keys(data) : keys;
  const now = Date.now();
  const stamps = { ...base.stamps };
  for (const k of touched) stamps[k] = { updatedAt: now, deviceId: base.deviceId };
  const outbox = [...new Set([...base.outbox, ...touched])];
  const state: LocalState = { ...base, data, stamps, outbox };
  const ok = writeStorage(state);
  snapshot = { state, saveFailed: !ok };
  emit();
}

function updateDay(date: DateStr, fn: (d: DayRecord, data: Dataset) => DayRecord) {
  update([`day:${date}`], (data) => {
    const cur = data.days[date] ?? { counts: {} };
    return { ...data, days: { ...data.days, [date]: fn({ ...cur, counts: { ...cur.counts } }, data) } };
  });
}

// ---------- Aktionen ----------

/** Zähler um delta ändern. Haken-Aufgaben bleiben zwischen 0 und 1. */
export function bump(date: DateStr, taskId: string, delta: number) {
  updateDay(date, (d, data) => {
    const t = tasksOnAll(data.versions, date).find((x) => x.id === taskId);
    let v = Math.max(0, (d.counts[taskId] ?? 0) + delta);
    if (t?.kind === "check") v = Math.min(1, v);
    if (v) d.counts[taskId] = v;
    else delete d.counts[taskId];
    return d;
  });
}

export function toggleCheck(date: DateStr, taskId: string) {
  updateDay(date, (d, data) => {
    const t = tasksOnAll(data.versions, date).find((x) => x.id === taskId);
    const full = (d.counts[taskId] ?? 0) >= (t ? targetOf(t) : 1);
    if (full) delete d.counts[taskId];
    else d.counts[taskId] = 1;
    return d;
  });
}

export function setAppointments(date: DateStr, channel: ChannelId, value: number) {
  updateDay(date, (d) => ({ ...d, appointments: { ...d.appointments, [channel]: Math.max(0, Math.round(value) || 0) } }));
}

/** Die festen Abschlussfelder sind ganze Zahlen, der Umsatz hat Cent. */
export function setOutcome(date: DateStr, field: "clients" | "partners" | "revenue", value: number) {
  const v = Math.max(0, Number(value) || 0);
  updateDay(date, (d) => ({ ...d, [field]: field === "revenue" ? Math.round(v * 100) / 100 : Math.round(v) }));
}

/** Rückmeldungen des Tages; 0 entfernt den Eintrag. */
export function setResponses(date: DateStr, value: number) {
  const v = Math.max(0, Math.round(Number(value) || 0));
  updateDay(date, (d) => {
    const next = { ...d };
    if (v) next.responses = v;
    else delete next.responses;
    return next;
  });
}

/** Wert eines eigenen Abschlussfelds an einem Tag; 0 entfernt ihn. */
export function setExtra(date: DateStr, id: string, value: number) {
  if (!isClosingId(id)) return;
  const v = Math.max(0, Math.round(Number(value) || 0));
  updateDay(date, (d) => {
    const extra = { ...d.extra };
    if (v) extra[id] = v;
    else delete extra[id];
    const next: DayRecord = { ...d, extra };
    if (!Object.keys(extra).length) delete next.extra;
    return next;
  });
}

export function setRest(date: DateStr, rest: boolean) {
  updateDay(date, (d) => {
    const next = { ...d };
    if (rest) next.rest = true;
    else delete next.rest;
    return next;
  });
}

export function setNote(date: DateStr, note: string) {
  updateDay(date, (d) => ({ ...d, note }));
}

/** Aufgabenliste speichern. Gilt ab heute, die Vergangenheit bleibt, wie sie war. */
export function saveTasks(list: Task[], today: DateStr) {
  update(["tasks"], (data) => ({ ...data, versions: reviseTasks(data.versions, list, today) }));
}

export type OwnTaskAdded = { ok: true; id: string; name: string; revived: boolean; before: TaskVersion[] };
export type OwnTaskRefused = { ok: false; reason: "empty" } | { ok: false; reason: "taken"; existing: Task };

/**
 * Eigenes Feld unter Gesundheit oder Entwicklung (own-tasks.ts). Gilt ab heute
 * wie jede andere Änderung an den Aufgaben. `before` sind die Fassungen dieser
 * Aufgabe von vorher, für „Rückgängig“; bei einem neuen Feld keine.
 */
export function addOwnTask(input: OwnTaskInput, today: DateStr): OwnTaskAdded | OwnTaskRefused {
  let out: OwnTaskAdded | OwnTaskRefused = { ok: false, reason: "empty" };
  update(
    () => (out.ok ? ["tasks"] : []),
    (data) => {
      const r = withOwnTask(currentTaskList(data.versions, today), input, newTaskId());
      if (!r.ok) {
        out = r;
        return data;
      }
      out = { ok: true, id: r.id, name: r.name, revived: r.revived, before: data.versions.filter((v) => v.id === r.id) };
      return { ...data, versions: reviseTasks(data.versions, r.next, today) };
    },
  );
  return out;
}

/**
 * Nimmt das Anlegen zurück: Die Aufgabe bekommt genau ihre Fassungen von
 * vorher, andere Aufgaben bleiben unberührt. War sie neu, verschwinden mit ihr
 * auch die Werte, die seitdem für sie gezählt wurden.
 */
export function undoOwnTask(id: string, before: readonly TaskVersion[]) {
  const days: string[] = [];
  update(
    () => ["tasks", ...days.map((d) => `day:${d}`)],
    (data) => {
      const versions = [...data.versions.filter((v) => v.id !== id), ...before];
      if (before.length) return { ...data, versions };
      const next = { ...data.days };
      for (const [d, rec] of Object.entries(data.days)) {
        if (!rec.counts || !(id in rec.counts)) continue;
        const counts = { ...rec.counts };
        delete counts[id];
        next[d] = { ...rec, counts };
        days.push(d);
      }
      return { ...data, versions, days: next };
    },
  );
}

// ---------- Abschluss: eigene Begriffe und Felder ----------
// Ein Datensatz "closing". Die Werte je Tag hängen an der Kennung des Felds,
// ein neuer Name ändert also nichts an den gezählten Zahlen.

/** Eigener Name für ein festes Abschlussfeld; leer heißt: Name ab Werk. */
export function setClosingName(key: ClosingKey, name: string) {
  update(["closing"], (data) => ({ ...data, closing: withClosingName(data.closing, key, name) }));
}

/**
 * Legt ein eigenes Abschlussfeld an. Gab es schon einmal ein Feld mit diesem
 * Namen, kommt es samt seiner Werte zurück (revived). null bei leerem oder
 * doppeltem Namen oder voller Liste.
 */
export function addClosingField(name: string): { id: string; revived: boolean } | null {
  let out: { id: string; revived: boolean } | null = null;
  update(
    () => (out ? ["closing"] : []),
    (data) => {
      const old = revivable(data.closing, name);
      const id = old?.id ?? newClosingId();
      const closing = withExtraField(data.closing, { id, name });
      if (closing === data.closing) return data;
      out = { id, revived: !!old };
      return { ...data, closing };
    },
  );
  return out;
}

export function renameClosingField(id: string, name: string) {
  update(["closing"], (data) => ({ ...data, closing: renamedExtra(data.closing, id, name) }));
}

/** Entfernt ein eigenes Feld; die gezählten Werte bleiben. Gibt Feld und Platz für „Rückgängig“ zurück. */
export function removeClosingField(id: string): { field: ClosingField; at: number } | null {
  let out: { field: ClosingField; at: number } | null = null;
  update(
    () => (out ? ["closing"] : []),
    (data) => {
      const at = data.closing.extra.findIndex((f) => f.id === id);
      if (at < 0) return data;
      out = { field: data.closing.extra[at], at };
      return { ...data, closing: withoutExtra(data.closing, id) };
    },
  );
  return out;
}

/** Holt ein entferntes Feld an seinen Platz zurück, samt seiner Werte. */
export function restoreClosingField(field: ClosingField, at: number) {
  update(["closing"], (data) => ({ ...data, closing: withExtraField(data.closing, field, at) }));
}

// ---------- Ziele und Reflexionen ----------

/** Ein Zielwert für einen Monat ("YYYY-MM") oder ein Jahr ("YYYY"). Umsatz mit Cent, sonst ganze Zahlen. */
export function setGoal(key: string, field: keyof Goal, value: number) {
  const v = Math.max(0, Number(value) || 0);
  const clean = field === "revenue" ? Math.round(v * 100) / 100 : Math.round(v);
  update([`goal:${key}`], (data) => ({
    ...data,
    goals: { ...data.goals, [key]: { ...EMPTY_GOAL, ...data.goals[key], [field]: clean } },
  }));
}

/** Rückblick für eine Woche ("YYYY-Www") oder einen Monat ("MYYYY-MM"). Leerer Text entfernt ihn. */
export function setReflection(key: string, text: string) {
  update([`reflection:${key}`], (data) => {
    const reflections = { ...data.reflections };
    if (text.trim()) reflections[key] = text;
    else delete reflections[key];
    return { ...data, reflections };
  });
}

/** Eine Profilangabe setzen (Seite Konto). Leerer Text entfernt sie. */
export function setProfileField(id: ProfileFieldId, value: string) {
  update(["profile"], (data) => ({ ...data, profile: withField(data.profile, id, value) }));
}

/** Erlaubnisse nach GewO im Profil. */
export function setProfilePermits(permits: readonly string[]) {
  update(["profile"], (data) => ({ ...data, profile: withPermits(data.profile, permits) }));
}

/** Eigene Überschrift des Widgets „Sonstiges“. Leer: wieder „Sonstiges“. */
export function setMiscTitle(title: string) {
  update(["misc"], (data) => ({ ...data, misc: withMiscTitle(data.misc, title) }));
}

/** Ein Feld in „Sonstiges“ anlegen oder ändern (gleiche Kennung). */
export function saveMiscField(field: MiscField, at?: number) {
  update(["misc"], (data) => ({ ...data, misc: withMiscField(data.misc, field, at) }));
}

export function removeMiscField(id: string) {
  update(["misc"], (data) => ({ ...data, misc: withoutMiscField(data.misc, id) }));
}

export interface ImportSummary {
  days: number;
  newContacts: number;
  tasks: number;
  /** Profilangaben in der Sicherung */
  profile: number;
  /** Angaben aus „Sonstiges“ in der Sicherung */
  misc: number;
  /** Eigene Abschlussbegriffe und -felder in der Sicherung */
  closing: number;
}

/** Liest eine Sicherung ein. Wirft BackupError bei fremden Dateien. */
export function importBackup(raw: unknown): ImportSummary {
  const { data: incoming, stats } = readBackup(raw);
  let newContacts = 0;
  let before = new Set<string>();
  const keys = (next: Dataset) => [
    "tasks",
    ...Object.keys(incoming.days).map((d) => `day:${d}`),
    ...Object.keys(incoming.goals).map((k) => `goal:${k}`),
    ...Object.keys(incoming.reflections).map((k) => `reflection:${k}`),
    ...next.contacts.filter((c) => !before.has(c.id)).map((c) => `contact:${c.id}`),
    ...(stats.profile ? ["profile"] : []),
    ...(stats.misc ? ["misc"] : []),
    ...(stats.closing ? ["closing"] : []),
  ];
  update(keys, (data) => {
    before = new Set(data.contacts.map((c) => c.id));
    const merged = mergeBackup(data, incoming);
    newContacts = merged.newContacts;
    return merged.data;
  });
  return { days: stats.days, newContacts, tasks: stats.tasks, profile: stats.profile, misc: stats.misc, closing: stats.closing };
}

/** Einstellungen, die mit in die Sicherung gehören (Darstellung, Dashboard, Branding). */
export const SETTING_KEYS = ["cockpit-prefs", "cockpit-look", "cockpit-brand"] as const;

export function exportBackup(): string {
  const s = getSnapshot();
  const settings: Record<string, unknown> = {};
  for (const k of SETTING_KEYS) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) settings[k] = JSON.parse(raw);
    } catch {
      /* ohne diese Einstellung */
    }
  }
  return JSON.stringify({ ...writeBackup(s ? s.state.data : emptyDataset()), settings }, null, 1);
}

/**
 * Stellt Einstellungen aus einer Sicherung wieder her. Die Werte werden beim
 * nächsten Lesen von den jeweiligen Modulen geprüft und bereinigt.
 */
export function importSettings(raw: unknown): number {
  const settings = (raw && typeof raw === "object" ? (raw as Record<string, unknown>).settings : null) as Record<string, unknown> | null;
  if (!settings || typeof settings !== "object") return 0;
  let n = 0;
  for (const k of SETTING_KEYS) {
    if (!(k in settings)) continue;
    try {
      localStorage.setItem(k, JSON.stringify(settings[k]));
      n++;
    } catch {
      /* Speicher voll oder gesperrt */
    }
  }
  return n;
}

/** Löscht alles, was das Cockpit auf diesem Gerät gespeichert hat. */
export function wipeDevice() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("cockpit-")) localStorage.removeItem(k);
  } catch {
    /* nichts zu löschen */
  }
  snapshot = null;
  listeners.forEach((l) => l());
}
