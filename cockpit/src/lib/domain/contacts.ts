/**
 * NPL-Kontakte. Übernommen aus dem Prototyp.
 *
 * Unter Weg B wird ein Kontakt als Ganzes im Browser verschlüsselt. Deshalb
 * liegt auch der Verlauf (history) im Kontakt selbst und nicht in einer
 * eigenen Tabelle: Ereignisse mit Datum je Kontakt würden sonst im Klartext
 * auf dem Server liegen.
 */
import {
  isStatus, PRIORITIES, POTENTIALS, PROXIMITY, stageOf, statusName,
  type PotentialId, type PriorityId, type StatusId,
} from "./catalog";
import { addDays, daysBetween, fmtShort, isDateStr, type DateStr } from "./dates";

export interface ContactEvent {
  date: DateStr;
  text: string;
}

export interface Contact {
  id: string;
  name: string;
  /** Telefon oder @profil */
  reach: string;
  potential: PotentialId;
  proximity: "" | "A" | "B" | "C";
  priority: PriorityId;
  status: StatusId;
  /** Höchste je erreichte Stufe, für den Trichter. */
  maxStage: number;
  lastContact: DateStr | "";
  nextStep: string;
  followUp: DateStr | "";
  note: string;
  age: string;
  job: string;
  income: string;
  topPartner: boolean;
  topClient: boolean;
  firstContact: DateStr | "";
  wonAt: DateStr | "";
  /**
   * Kontaktstopp: Die Person möchte nicht (mehr) angesprochen werden. Sie
   * fällt aus Vorschlägen und Wiedervorlagen, ihre Daten bleiben, bis du sie
   * löschst.
   */
  stop: boolean;
  stopSince: DateStr | "";
  history: ContactEvent[];
  createdAt: number;
}

export const HISTORY_LIMIT = 40;

/** Altwerte aus der Planungstabelle auf die neuen Schlüssel abbilden. */
const POTENTIAL_MAP: Record<string, PotentialId> = {
  Vertriebspartner: "vp", Mandant: "mandant", EG: "eg", Empfehlungsgeber: "eg", "": "offen",
};
const PRIORITY_MAP: Record<string, PriorityId> = {
  Hoch: "hoch", Mittel: "mittel", Niedrig: "niedrig", NPC: "niedrig", "": "mittel",
};

function legacyStatus(r: Record<string, unknown>): StatusId {
  if (r.term === "Ja") return "termin";
  if (r.term === "Abgelehnt (Followup)") return "followup";
  if (r.ki === "Ja") return "interesse";
  if (r.ki === "Nein") return "nein";
  if (r.lk) return "kontaktiert";
  return "neu";
}

export function newContactId(): string {
  return globalThis.crypto.randomUUID();
}

const s = (v: unknown): string => (v == null ? "" : String(v));
const date = (v: unknown): DateStr | "" => (isDateStr(v) ? v : "");

/**
 * Macht aus einem beliebigen Eintrag einen gültigen Kontakt. Versteht die
 * Kurzschlüssel des Prototyps (vn, nn, tel, pot, prio, lk, fu, …) und die
 * Spalten der alten Planungstabelle (term, ki).
 */
export function normalizeContact(raw: unknown): Contact {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let status: StatusId;
  if (isStatus(r.status)) status = r.status;
  else if (r.term != null || r.ki != null || r.lk) status = legacyStatus(r);
  else status = "neu";

  const potRaw = s(r.potential ?? r.pot);
  const potential: PotentialId = POTENTIALS.some((p) => p.id === potRaw)
    ? (potRaw as PotentialId)
    : POTENTIAL_MAP[potRaw] ?? "offen";
  const prioRaw = s(r.priority ?? r.prio);
  const priority: PriorityId = PRIORITIES.some((p) => p.id === prioRaw)
    ? (prioRaw as PriorityId)
    : PRIORITY_MAP[prioRaw] ?? "mittel";
  const proxRaw = s(r.proximity ?? r.nahe);
  const proximity = (PROXIMITY as readonly string[]).includes(proxRaw) ? (proxRaw as Contact["proximity"]) : "";

  const name = r.name != null ? s(r.name).trim() : `${s(r.vn)} ${s(r.nn)}`.trim();
  const histRaw = Array.isArray(r.history) ? r.history : Array.isArray(r.hist) ? r.hist : [];
  const history: ContactEvent[] = histRaw
    .map((e) => {
      const o = (e ?? {}) as Record<string, unknown>;
      return { date: date(o.date ?? o.d), text: s(o.text ?? o.t) };
    })
    .filter((e): e is ContactEvent => Boolean(e.date) && Boolean(e.text))
    .slice(-HISTORY_LIMIT);

  return {
    id: s(r.id) || newContactId(),
    name,
    reach: s(r.reach ?? r.kontakt ?? r.tel),
    potential,
    proximity,
    priority,
    status,
    maxStage: Math.max(Number(r.maxStage ?? r.maxst) || 0, stageOf(status)),
    lastContact: date(r.lastContact ?? r.lk),
    nextStep: s(r.nextStep ?? r.next ?? r.ns),
    followUp: date(r.followUp ?? r.fu),
    note: s(r.note ?? r.notiz),
    age: s(r.age ?? r.alter),
    job: s(r.job ?? r.beruf),
    income: s(r.income ?? r.eink),
    topPartner: Boolean(r.topPartner ?? r.topvp),
    topClient: Boolean(r.topClient ?? r.topmd),
    firstContact: date(r.firstContact ?? r.first),
    wonAt: date(r.wonAt ?? r.won),
    stop: Boolean(r.stop ?? r.kontaktstopp),
    stopSince: Boolean(r.stop ?? r.kontaktstopp) ? date(r.stopSince) : "",
    history,
    createdAt: Number(r.createdAt ?? r.ts) || Date.now(),
  };
}

export function createContact(name: string, reach: string, now = Date.now()): Contact {
  return normalizeContact({ id: newContactId(), name, reach, status: "neu", createdAt: now });
}

export function addHistory(c: Contact, today: DateStr, text: string): Contact {
  return { ...c, history: [...c.history, { date: today, text }].slice(-HISTORY_LIMIT) };
}

/** Statuswechsel mit allen Folgen: Verlauf, Erstkontakt, Abschlussdatum, höchste Stufe. */
export function setStatus(c: Contact, next: StatusId, today: DateStr): Contact {
  if (c.status === next) return c;
  const stage = stageOf(next);
  let out: Contact = {
    ...c,
    status: next,
    maxStage: Math.max(c.maxStage, stage),
    firstContact: stage >= 1 && !c.firstContact ? today : c.firstContact,
    wonAt: next === "gewonnen" && !c.wonAt ? today : c.wonAt,
    lastContact: stage >= 1 ? today : c.lastContact,
  };
  out = addHistory(out, today, `Status: ${statusName(c.status)} → ${statusName(next)}`);
  return out;
}

export function markContacted(c: Contact, today: DateStr): Contact {
  if (stageOf(c.status) < 1) return setStatus(c, "kontaktiert", today);
  return addHistory({ ...c, lastContact: today }, today, "Kontaktiert");
}

export function scheduleFollowUp(c: Contact, date: DateStr, today: DateStr): Contact {
  return addHistory({ ...c, followUp: date }, today, `Wiedervorlage auf ${fmtShort(date)}`);
}

/** Kontaktstopp setzen oder aufheben. Eine offene Wiedervorlage entfällt dabei. */
export function setStop(c: Contact, on: boolean, today: DateStr): Contact {
  if (c.stop === on) return c;
  return addHistory(
    { ...c, stop: on, stopSince: on ? today : "", followUp: on ? "" : c.followUp },
    today,
    on ? "Kontaktstopp gesetzt" : "Kontaktstopp aufgehoben",
  );
}

/** Wer noch angesprochen werden kann: ohne „Kein Interesse“ und ohne Kontaktstopp. */
export const liveContacts = (all: readonly Contact[]) => all.filter((c) => c.status !== "nein" && !c.stop);

export const dueFollowUps = (all: readonly Contact[], today: DateStr) =>
  liveContacts(all)
    .filter((c) => c.followUp && c.followUp <= today)
    .sort((a, b) => (a.followUp < b.followUp ? -1 : 1));

export const overdueFollowUps = (all: readonly Contact[], today: DateStr) =>
  liveContacts(all).filter((c) => c.followUp && c.followUp < today);

/** Schlüssel zum Erkennen doppelter Namen. */
export const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-zäöüß0-9]/g, "");

/**
 * Schlüssel für die Kontaktmöglichkeit: Telefonnummern über die letzten neun
 * Ziffern (+49 170 … und 0170 … sind gleich), Profile ohne Groß- und
 * Kleinschreibung. Zu kurze Angaben ergeben keinen Schlüssel.
 */
export function reachKey(reach: string): string {
  const t = reach.trim().toLowerCase();
  if (!t) return "";
  if (/^[+0-9 ()/.-]+$/.test(t)) {
    const digits = t.replace(/\D/g, "");
    return digits.length >= 6 ? `tel:${digits.slice(-9)}` : "";
  }
  const handle = t.replace(/\s+/g, "").replace(/^@/, "");
  return handle.length >= 3 ? `id:${handle}` : "";
}

/**
 * Mögliche Doppelte: gleicher Name (mindestens drei Zeichen) oder gleiche
 * Telefonnummer bzw. gleiches Profil. Gibt die Kennungen aller Betroffenen.
 */
export function duplicateIds(all: readonly Contact[]): Set<string> {
  const groups = new Map<string, string[]>();
  const add = (key: string, id: string) => {
    if (!key) return;
    const g = groups.get(key);
    if (g) g.push(id);
    else groups.set(key, [id]);
  };
  for (const c of all) {
    const n = nameKey(c.name);
    add(n.length >= 3 ? `name:${n}` : "", c.id);
    add(reachKey(c.reach), c.id);
  }
  const out = new Set<string>();
  for (const ids of groups.values()) if (ids.length > 1) ids.forEach((id) => out.add(id));
  return out;
}

/** Andere Kontakte mit demselben Namen oder derselben Kontaktmöglichkeit. */
export function duplicatesOf(c: Contact, all: readonly Contact[]): Contact[] {
  const n = nameKey(c.name);
  const r = reachKey(c.reach);
  return all.filter((x) => x.id !== c.id && ((n.length >= 3 && nameKey(x.name) === n) || (r && reachKey(x.reach) === r)));
}

const POTENTIAL_WEIGHT: Record<PotentialId, number> = { vp: 2, mandant: 2, eg: 1, offen: 0 };
const PROXIMITY_WEIGHT: Record<Contact["proximity"], number> = { A: 2, B: 1, "": 1, C: 0 };

/**
 * Vorgeschlagene Priorität aus Potenzial und Kontaktnähe. Ohne beides bleibt
 * es bei „Mittel“. Punkte: Vertriebspartner und Mandant 2, Empfehlungsgeber 1;
 * Nähe A 2, B 1, unbekannt 1, C 0. Ab 4 Punkten „Hoch“, ab 2 „Mittel“.
 */
export function autoPriority(c: Pick<Contact, "potential" | "proximity">): PriorityId {
  if (c.potential === "offen" && c.proximity === "") return "mittel";
  const p = POTENTIAL_WEIGHT[c.potential] + PROXIMITY_WEIGHT[c.proximity];
  return p >= 4 ? "hoch" : p >= 2 ? "mittel" : "niedrig";
}

/** Erklärung zur vorgeschlagenen Priorität, in einem Satz. */
export function autoPriorityWhy(c: Pick<Contact, "potential" | "proximity">): string {
  const pot = POTENTIALS.find((p) => p.id === c.potential)?.name ?? "offen";
  const near = c.proximity ? `Nähe ${c.proximity}` : "Nähe unbekannt";
  return `${pot}, ${near}`;
}

/**
 * Priorität folgt Potenzial und Nähe automatisch, solange du sie nicht selbst
 * geändert hast: Stand sie auf dem alten Vorschlag, gilt der neue.
 */
export function followAutoPriority(prev: Contact, next: Contact): Contact {
  if (prev.priority !== autoPriority(prev) || next.priority !== prev.priority) return next;
  const p = autoPriority(next);
  return p === next.priority ? next : { ...next, priority: p };
}

/** Nach wie vielen Tagen nachfassen, je Status (vor Anpassung an die Priorität). */
const FOLLOW_DAYS: Partial<Record<StatusId, { days: number; why: string }>> = {
  neu: { days: 1, why: "Noch nicht angesprochen: bald den ersten Kontakt machen." },
  offen: { days: 1, why: "Noch nicht angesprochen: bald den ersten Kontakt machen." },
  kontaktiert: { days: 3, why: "Nach dem ersten Kontakt nachfassen, solange das Gespräch frisch ist." },
  gespraech: { days: 4, why: "Das Gespräch läuft: dranbleiben, ohne zu drängen." },
  interesse: { days: 2, why: "Interesse ist da: zeitnah den nächsten Schritt anbieten." },
  followup: { days: 7, why: "Follow-up vereinbart: nach einer Woche wieder melden." },
  termin: { days: 1, why: "Termin steht: am Tag danach nachbereiten." },
  beratung: { days: 3, why: "Nach der Beratung die Entscheidung einholen." },
  gewonnen: { days: 30, why: "Nach einem Monat nach Zufriedenheit und Empfehlungen fragen." },
  nein: { days: 90, why: "Kein Interesse: frühestens in drei Monaten neu versuchen." },
};

export interface FollowUpSuggestion {
  date: DateStr;
  days: number;
  why: string;
}

/**
 * Vorschlag für die nächste Wiedervorlage aus Status und Priorität: hohe
 * Priorität halbiert den Abstand, niedrige verdoppelt ihn. Kein Vorschlag bei
 * Kontaktstopp.
 */
export function suggestFollowUp(c: Contact, today: DateStr): FollowUpSuggestion | null {
  if (c.stop) return null;
  const base = FOLLOW_DAYS[c.status];
  if (!base) return null;
  const factor = c.priority === "hoch" ? 0.5 : c.priority === "niedrig" ? 2 : 1;
  const days = Math.max(1, Math.round(base.days * factor));
  const prio = factor === 1 ? "" : c.priority === "hoch" ? " Hohe Priorität: halber Abstand." : " Niedrige Priorität: doppelter Abstand.";
  return { date: addDays(today, days), days, why: base.why + prio };
}

/** Namensliste als Tabelle für CSV: die sieben Spalten der Liste plus Verlauf-Angaben. */
export function contactsCsvRows(all: readonly Contact[]): string[][] {
  const head = ["Name", "Kontaktmöglichkeit", "Potenzial", "Priorität", "Status", "Nächste Aktion", "Follow-up", "Letzter Kontakt", "Kontaktnähe", "Kontaktstopp", "Notiz"];
  const pot = (id: string) => POTENTIALS.find((p) => p.id === id)?.name ?? "";
  const prio = (id: string) => PRIORITIES.find((p) => p.id === id)?.name ?? "";
  return [head, ...all.map((c) => [
    c.name, c.reach, pot(c.potential), prio(c.priority), statusName(c.status), c.nextStep, c.followUp, c.lastContact, c.proximity,
    c.stop ? `ja, seit ${c.stopSince || "unbekannt"}` : "", c.note,
  ])];
}

/**
 * Wen heute kontaktieren: Priorität, fällige Wiedervorlage, Stillstand.
 * „Kein Interesse“ und Gewonnene fallen immer raus.
 */
export function todayList(all: readonly Contact[], today: DateStr, limit = 12): Contact[] {
  const score = (c: Contact): number => {
    let sc = 0;
    if (c.priority === "hoch") sc += 40;
    else if (c.priority === "mittel") sc += 20;
    if (c.followUp) {
      if (c.followUp < today) sc += 50;
      else if (c.followUp === today) sc += 35;
    }
    const st = stageOf(c.status);
    if (st >= 2 && st < 5) sc += 25;
    if (c.status === "followup") sc += 20;
    if (c.status === "neu" || c.status === "offen") sc += 10;
    if (c.lastContact) {
      const days = daysBetween(c.lastContact, today);
      if (days >= 14) sc += Math.min(25, days / 2);
    } else sc += 12;
    if (c.topPartner || c.topClient) sc += 15;
    return sc;
  };
  return liveContacts(all)
    .filter((c) => c.status !== "gewonnen")
    .map((c) => ({ c, sc: score(c) }))
    .sort((a, b) => b.sc - a.sc)
    .slice(0, limit)
    .map((o) => o.c);
}

// ---------- Namensliste: Filter, Reihenfolge, Spalten ----------

export type QuickFilter = "" | "fu" | "od" | "topvp" | "topmd" | "dup" | "stop";

export interface ContactFilter {
  q: string;
  potential: PotentialId | "";
  priority: PriorityId | "";
  status: StatusId | "";
  only: QuickFilter;
}

export const NO_FILTER: ContactFilter = { q: "", potential: "", priority: "", status: "", only: "" };

export const QUICK_FILTERS: { id: QuickFilter; name: string }[] = [
  { id: "", name: "Alle anzeigen" },
  { id: "fu", name: "Follow-up fällig" },
  { id: "od", name: "Überfällig" },
  { id: "topvp", name: "Top 25 Vertriebspartner" },
  { id: "topmd", name: "Top 50 Mandanten" },
  { id: "dup", name: "Mögliche Doppelte" },
  { id: "stop", name: "Kontaktstopp" },
];

export const isFiltered = (f: ContactFilter): boolean =>
  Boolean(f.q.trim() || f.potential || f.priority || f.status || f.only);

const PRIO_ORDER: Record<PriorityId, number> = { hoch: 0, mittel: 1, niedrig: 2 };

/**
 * Filter und Reihenfolge der Namensliste wie im Prototyp: zuerst Priorität,
 * dann die früheste Wiedervorlage, dann die Reihenfolge der Erfassung.
 */
export function filterContacts(all: readonly Contact[], f: ContactFilter, today: DateStr): Contact[] {
  const q = f.q.trim().toLowerCase();
  const dups = f.only === "dup" ? duplicateIds(all) : null;
  return all
    .filter((c) => {
      if (q && !`${c.name} ${c.reach} ${c.nextStep} ${c.note} ${c.job}`.toLowerCase().includes(q)) return false;
      if (f.potential && c.potential !== f.potential) return false;
      if (f.priority && c.priority !== f.priority) return false;
      if (f.status && c.status !== f.status) return false;
      switch (f.only) {
        case "fu":
          return Boolean(c.followUp) && c.followUp <= today && c.status !== "nein" && !c.stop;
        case "od":
          return Boolean(c.followUp) && c.followUp < today && c.status !== "nein" && !c.stop;
        case "dup":
          return dups!.has(c.id);
        case "stop":
          return c.stop;
        case "topvp":
          return c.topPartner;
        case "topmd":
          return c.topClient;
        default:
          return true;
      }
    })
    .sort((x, y) => {
      const d = PRIO_ORDER[x.priority] - PRIO_ORDER[y.priority];
      if (d) return d;
      const fx = x.followUp || "9999";
      const fy = y.followUp || "9999";
      if (fx !== fy) return fx < fy ? -1 : 1;
      return x.createdAt - y.createdAt;
    });
}

/** Spalten der Kanban-Ansicht. Jeder Status gehört zu genau einer Spalte. */
export const KANBAN: { name: string; statuses: StatusId[] }[] = [
  { name: "Neu", statuses: ["neu", "offen"] },
  { name: "Kontaktiert", statuses: ["kontaktiert"] },
  { name: "Im Gespräch", statuses: ["gespraech", "interesse", "followup"] },
  { name: "Termin", statuses: ["termin"] },
  { name: "Beratung", statuses: ["beratung"] },
  { name: "Gewonnen", statuses: ["gewonnen"] },
  { name: "Kein Interesse", statuses: ["nein"] },
];

/** Warum ein Kontakt in „Heute kontaktieren“ steht, in wenigen Worten. */
export function todayReason(c: Contact, today: DateStr): "überfällig" | "heute fällig" | "hohe Priorität" | "" {
  if (c.followUp && c.followUp < today) return "überfällig";
  if (c.followUp === today) return "heute fällig";
  if (c.priority === "hoch") return "hohe Priorität";
  return "";
}
