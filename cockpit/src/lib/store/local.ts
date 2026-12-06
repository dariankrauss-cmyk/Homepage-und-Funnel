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
import { emptyDataset, mergeBackup, readBackup, writeBackup, type Dataset } from "../domain/backup";
import type { DateStr } from "../domain/dates";
import type { DayRecord } from "../domain/performance";
import { DEFAULT_TASKS, initialVersions, reviseTasks, targetOf, tasksOnAll, type Task } from "../domain/tasks";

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
}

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
  return { schema: 1, deviceId: globalThis.crypto.randomUUID(), data, stamps: {}, outbox: [] };
}

function readStorage(): LocalState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as LocalState;
    if (o?.schema !== 1 || !o.data) return null;
    return {
      schema: 1,
      deviceId: o.deviceId || globalThis.crypto.randomUUID(),
      data: { ...emptyDataset(), ...o.data },
      stamps: o.stamps ?? {},
      outbox: Array.isArray(o.outbox) ? o.outbox : [],
    };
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

/** Mandanten und Vertriebspartner sind ganze Zahlen, der Umsatz hat Cent. */
export function setOutcome(date: DateStr, field: "clients" | "partners" | "revenue", value: number) {
  const v = Math.max(0, Number(value) || 0);
  updateDay(date, (d) => ({ ...d, [field]: field === "revenue" ? Math.round(v * 100) / 100 : Math.round(v) }));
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

export interface ImportSummary {
  days: number;
  newContacts: number;
  tasks: number;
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
  ];
  update(keys, (data) => {
    before = new Set(data.contacts.map((c) => c.id));
    const merged = mergeBackup(data, incoming);
    newContacts = merged.newContacts;
    return merged.data;
  });
  return { days: stats.days, newContacts, tasks: stats.tasks };
}

export function exportBackup(): string {
  const s = getSnapshot();
  return JSON.stringify(writeBackup(s ? s.state.data : emptyDataset()), null, 1);
}
