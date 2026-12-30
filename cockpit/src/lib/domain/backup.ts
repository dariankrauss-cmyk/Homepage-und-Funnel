/**
 * Sicherung und Übernahme.
 *
 * Liest die JSON-Sicherung des Prototyps (app "praelux-cockpit", Version 3),
 * die ältere Fassung aus der Planungstabelle (app "praelux-planung") und das
 * eigene Format dieser App. Alte Zähler-Listen werden über die Position auf
 * die Aufgaben-Kennungen des Prototyps abgebildet.
 *
 * Version 2 kennt Rückmeldungen je Tag. Aus älteren Sicherungen kommen sie
 * aus dem Verlauf der Kontakte der früheren Namensliste (withLegacyResponses).
 */
import { CHANNELS, type ChannelId } from "./catalog";
import { closingCount, emptyClosing, isClosingId, mergeClosing, normalizeClosing, type ClosingSetup } from "./closing";
import { nameKey, normalizeContact, responsesByDay, type Contact } from "./contacts";
import { isDateStr } from "./dates";
import { emptyMisc, mergeMisc, miscCount, normalizeMisc, type MiscBoard } from "./misc";
import type { DayRecord, Days } from "./performance";
import { filledIn, normalizeProfile, PROFILE_WIDGET_IDS, type Profile } from "./profile";
import { normalizeGoal, type Goals } from "./quotas";
import { LEGACY_TASKS, normalizeTask, versionsFromSnapshots, type TaskVersion } from "./tasks";

export const BACKUP_APP = "cockpit";
export const BACKUP_VERSION = 2;
const LEGACY_APPS = ["praelux-cockpit", "praelux-planung"];

export interface Dataset {
  versions: TaskVersion[];
  days: Days;
  /** Kontakte der früheren Namensliste; bleiben erhalten, auch ohne eigene Seite. */
  contacts: Contact[];
  goals: Goals;
  /** Schlüssel "YYYY-Www" (Woche) oder "MYYYY-MM" (Monat), wie im Prototyp. */
  reflections: Record<string, string>;
  /** Persönliche Angaben, nur für die Person selbst (Seite Konto). */
  profile: Profile;
  /** Eigene Felder im Widget „Sonstiges“ (Dashboard). */
  misc: MiscBoard;
  /** Namen der Abschlussfelder und eigene Felder (Tagesplanung). */
  closing: ClosingSetup;
}

export const emptyDataset = (): Dataset => ({
  versions: [], days: {}, contacts: [], goals: {}, reflections: {}, profile: {}, misc: emptyMisc(), closing: emptyClosing(),
});

export class BackupError extends Error {}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown) => Math.max(0, Number(v) || 0);

/** Zähler: Objekt je Kennung (neu) oder Liste je Position (alt). */
function legacyCounts(r: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  const src = r.counts ?? r.c;
  if (src && typeof src === "object" && !Array.isArray(src)) {
    for (const [k, v] of Object.entries(src)) if (num(v) > 0) out[k] = num(v);
    return out;
  }
  const arr = Array.isArray(r.c) ? r.c : Array.isArray(r.t) ? r.t : null;
  if (arr) {
    arr.forEach((v, i) => {
      const t = LEGACY_TASKS[i];
      if (t && num(v) > 0) out[t.id] = num(v);
    });
  }
  return out;
}

export function normalizeDay(raw: unknown): DayRecord {
  const r = obj(raw);
  const rec: DayRecord = { counts: legacyCounts(r) };
  const note = r.note;
  if (typeof note === "string" && note) rec.note = note;
  if (r.rest) rec.rest = true;
  if (num(r.responses)) rec.responses = num(r.responses);
  const a = obj(r.appointments ?? r.term);
  const appts: Partial<Record<ChannelId, number>> = {};
  for (const ch of CHANNELS) if (num(a[ch.id]) > 0) appts[ch.id] = num(a[ch.id]);
  if (Object.keys(appts).length) rec.appointments = appts;
  if (num(r.clients ?? r.mand)) rec.clients = num(r.clients ?? r.mand);
  if (num(r.partners ?? r.vp)) rec.partners = num(r.partners ?? r.vp);
  const extra: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(r.extra))) if (isClosingId(k) && num(v) > 0) extra[k] = num(v);
  if (Object.keys(extra).length) rec.extra = extra;
  if (num(r.revenue ?? r.umsatz)) rec.revenue = num(r.revenue ?? r.umsatz);
  return rec;
}

/**
 * Rückmeldungen aus dem Verlauf der früheren Namensliste in die Tageswerte
 * übernehmen: je Tag so viele, wie Kontakte dort ihre erste Rückmeldung
 * hatten. Tage, an denen schon Rückmeldungen gezählt sind, bleiben, wie sie sind.
 */
export function withLegacyResponses(days: Days, contacts: readonly Contact[]): Days {
  const add = responsesByDay(contacts);
  if (!Object.keys(add).length) return days;
  const out: Days = { ...days };
  for (const [d, n] of Object.entries(add)) {
    const cur = out[d] ?? { counts: {} };
    if (cur.responses) continue;
    out[d] = { ...cur, responses: n };
  }
  return out;
}

/** Fassungen des Prototyps: Wert ist eine Liste oder {items: Liste}. */
function snapshotsOf(revs: unknown): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(obj(revs))) {
    const items = Array.isArray(v) ? v : Array.isArray(obj(v).items) ? (obj(v).items as unknown[]) : null;
    if (items) out[k] = items;
  }
  return out;
}

export interface ImportResult {
  data: Dataset;
  stats: { days: number; contacts: number; tasks: number; profile: number; misc: number; closing: number };
}

/** Anzahl der Angaben im Profil, über Visitenkarte und alle Bereiche. */
export const profileCount = (p: Profile): number => filledIn(p, null) + PROFILE_WIDGET_IDS.reduce((n, w) => n + filledIn(p, w), 0);

/** Liest eine Sicherung. Wirft BackupError, wenn es keine Sicherung dieser App ist. */
export function readBackup(raw: unknown): ImportResult {
  const o = obj(raw);
  const app = String(o.app ?? "");
  const own = app === BACKUP_APP;
  if (!own && !LEGACY_APPS.includes(app)) throw new BackupError("Das ist keine Sicherung dieser App.");

  let versions: TaskVersion[];
  if (own && Array.isArray(o.versions)) {
    versions = (o.versions as unknown[]).flatMap((v, i) => {
      const r = obj(v);
      if (!isDateStr(r.validFrom)) return [];
      return [{ ...normalizeTask(r, i), validFrom: r.validFrom as string, position: Number(r.position) || 0 }];
    });
  } else {
    const tasks = Array.isArray(o.tasks) && o.tasks.length
      ? (o.tasks as unknown[]).map((t, i) => normalizeTask(t, i))
      : LEGACY_TASKS.map((t, i) => normalizeTask(t, i));
    versions = versionsFromSnapshots(snapshotsOf(o.revs), tasks);
  }

  let days: Days = {};
  for (const [k, v] of Object.entries(obj(o.days))) {
    if (!isDateStr(k) || !v) continue;
    days[k] = normalizeDay(v);
  }

  const contacts: Contact[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(o.contacts) ? o.contacts : Array.isArray(o.npl) ? o.npl : [];
  for (const r of list as unknown[]) {
    const c = normalizeContact(r);
    const key = nameKey(c.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    contacts.push(c);
  }

  const goals: Goals = {};
  for (const [k, v] of Object.entries(obj(o.goals))) goals[k] = normalizeGoal(v);

  const reflections: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(o.reflections ?? o.refl))) {
    const text = typeof v === "string" ? v : typeof obj(v).t === "string" ? (obj(v).t as string) : "";
    if (text) reflections[k] = text;
  }

  const profile = normalizeProfile(o.profile);
  const misc = normalizeMisc(o.misc);
  const closing = normalizeClosing(o.closing);
  // Vor Version 2 gab es Rückmeldungen nur in der Namensliste.
  if (!own || !(Number(o.v) >= 2)) days = withLegacyResponses(days, contacts);

  return {
    data: { versions, days, contacts, goals, reflections, profile, misc, closing },
    stats: {
      days: Object.keys(days).length, contacts: contacts.length, tasks: new Set(versions.map((v) => v.id)).size,
      profile: profileCount(profile), misc: miscCount(misc), closing: closingCount(closing),
    },
  };
}

/**
 * Führt eine gelesene Sicherung mit dem Bestand zusammen, wie der Prototyp:
 * Aufgaben-Fassungen werden ersetzt, Tage je Datum überschrieben, Kontakte mit
 * schon vorhandenem Namen übersprungen, Ziele und Reflexionen je Schlüssel gesetzt,
 * Profilangaben je Feld, eigene Felder aus „Sonstiges“ je Kennung, Namen der
 * Abschlussfelder je Feld und eigene Abschlussfelder je Kennung.
 */
export function mergeBackup(current: Dataset, incoming: Dataset): { data: Dataset; newContacts: number } {
  const have = new Set(current.contacts.map((c) => nameKey(c.name)));
  const fresh = incoming.contacts.filter((c) => !have.has(nameKey(c.name)));
  return {
    data: {
      versions: incoming.versions.length ? incoming.versions : current.versions,
      days: { ...current.days, ...incoming.days },
      contacts: [...current.contacts, ...fresh],
      goals: { ...current.goals, ...incoming.goals },
      reflections: { ...current.reflections, ...incoming.reflections },
      // Angaben der Sicherung gelten je Feld; was sie nicht enthält, bleibt.
      profile: { ...current.profile, ...incoming.profile },
      misc: mergeMisc(current.misc, incoming.misc),
      closing: mergeClosing(current.closing, incoming.closing),
    },
    newContacts: fresh.length,
  };
}

export function writeBackup(data: Dataset, now = new Date()) {
  return {
    app: BACKUP_APP,
    v: BACKUP_VERSION,
    exported: now.toISOString(),
    versions: data.versions,
    days: data.days,
    contacts: data.contacts,
    goals: data.goals,
    reflections: data.reflections,
    profile: data.profile,
    misc: data.misc,
    closing: data.closing,
  };
}
