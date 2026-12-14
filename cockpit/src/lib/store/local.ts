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
import { createContact, nameKey, normalizeContact, type Contact } from "../domain/contacts";
import type { DateStr } from "../domain/dates";
import type { DayRecord } from "../domain/performance";
import type { ParsedContact } from "../domain/phonebook";
import { normalizeProfile, withField, withPermits, type ProfileFieldId } from "../domain/profile";
import { normalizeMisc, withMiscField, withMiscTitle, withoutMiscField, type MiscField } from "../domain/misc";
import { EMPTY_GOAL, type Goal } from "../domain/quotas";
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
      data: { ...emptyDataset(), ...o.data, profile: normalizeProfile(o.data.profile), misc: normalizeMisc(o.data.misc) },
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

// ---------- Kontakte (NPL) ----------
// Jeder Kontakt ist ein eigener Datensatz "contact:<id>". Gelöscht wird, indem
// der Kontakt verschwindet und sein Schlüssel in der Warteschlange bleibt: Der
// Abgleich (M3) schickt daraus einen Grabstein an den Server.

/** Neuer Kontakt aus der Schnellerfassung. Gibt seine Kennung zurück. */
export function addContact(name: string, reach: string): string {
  const c = createContact(name.trim(), reach.trim());
  update([`contact:${c.id}`], (data) => ({ ...data, contacts: [...data.contacts, c] }));
  return c.id;
}

/**
 * Ändert einen Kontakt auf dem neuesten gespeicherten Stand. Gibt fn den
 * Kontakt unverändert zurück oder ist er inzwischen gelöscht, wird nichts
 * gestempelt.
 */
export function updateContact(id: string, fn: (c: Contact) => Contact) {
  let changed = false;
  update(
    () => (changed ? [`contact:${id}`] : []),
    (data) => {
      const contacts = data.contacts.map((c) => {
        if (c.id !== id) return c;
        const next = fn(c);
        if (next === c) return c;
        changed = true;
        return normalizeContact({ ...next, id });
      });
      return changed ? { ...data, contacts } : data;
    },
  );
}

export function deleteContact(id: string) {
  update([`contact:${id}`], (data) => ({ ...data, contacts: data.contacts.filter((c) => c.id !== id) }));
}

/**
 * Übernimmt gelesene Namen. Schon vorhandene Namen werden übersprungen.
 * max begrenzt die Zahl neuer Kontakte (Tarifgrenze). Gibt die Zahl neuer
 * Kontakte zurück.
 */
export function importContacts(rows: readonly ParsedContact[], max = Infinity): number {
  let added: Contact[] = [];
  update(
    () => added.map((c) => `contact:${c.id}`),
    (data) => {
      const have = new Set(data.contacts.map((c) => nameKey(c.name)));
      const now = Date.now();
      added = [];
      for (const r of rows) {
        if (added.length >= max) break;
        const key = nameKey(r.name);
        if (!key || have.has(key)) continue;
        have.add(key);
        // Fortlaufende Zeitstempel halten die Reihenfolge der Datei.
        added.push(createContact(r.name.trim(), r.reach.trim(), now + added.length));
      }
      return added.length ? { ...data, contacts: [...data.contacts, ...added] } : data;
    },
  );
  return added.length;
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
  ];
  update(keys, (data) => {
    before = new Set(data.contacts.map((c) => c.id));
    const merged = mergeBackup(data, incoming);
    newContacts = merged.newContacts;
    return merged.data;
  });
  return { days: stats.days, newContacts, tasks: stats.tasks, profile: stats.profile, misc: stats.misc };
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
