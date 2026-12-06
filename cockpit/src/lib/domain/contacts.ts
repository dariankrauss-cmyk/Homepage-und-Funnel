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
import { daysBetween, fmtShort, isDateStr, type DateStr } from "./dates";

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

export const liveContacts = (all: readonly Contact[]) => all.filter((c) => c.status !== "nein");

export const dueFollowUps = (all: readonly Contact[], today: DateStr) =>
  liveContacts(all)
    .filter((c) => c.followUp && c.followUp <= today)
    .sort((a, b) => (a.followUp < b.followUp ? -1 : 1));

export const overdueFollowUps = (all: readonly Contact[], today: DateStr) =>
  liveContacts(all).filter((c) => c.followUp && c.followUp < today);

/** Schlüssel zum Erkennen doppelter Namen. */
export const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-zäöüß0-9]/g, "");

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
