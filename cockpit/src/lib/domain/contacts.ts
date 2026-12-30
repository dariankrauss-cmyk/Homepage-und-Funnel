/**
 * Kontakte aus der früheren Namensliste (NPL).
 *
 * Die Namensliste gibt es im Cockpit nicht mehr. Gespeicherte Kontakte
 * bleiben trotzdem erhalten: Sie stehen in jeder Sicherung, lassen sich auf
 * der Seite „Daten“ als CSV mitnehmen, und ihre Rückmeldungen gehen beim
 * Umstieg einmal in die Tageswerte über (responsesByDay), damit Leistungskette
 * und Quoten ihre Vergangenheit behalten.
 *
 * Unter Weg B wird ein Kontakt als Ganzes im Browser verschlüsselt. Deshalb
 * liegt auch der Verlauf (history) im Kontakt selbst und nicht in einer
 * eigenen Tabelle.
 */
import {
  isStatus, PRIORITIES, POTENTIALS, PROXIMITY, STATUSES, stageOf, statusName,
  type PotentialId, type PriorityId, type StatusId,
} from "./catalog";
import { isDateStr, type DateStr } from "./dates";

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

export const nameKey = (name: string): string => name.toLowerCase().replace(/[^a-zäöüß0-9]/g, "");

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

/** Stufe eines Statusnamens aus dem Verlauf, z. B. „Im Gespräch“ → 2. */
const STAGE_BY_NAME = new Map(STATUSES.map((st) => [st.name, st.stage]));
const STATUS_LINE = /^Status: (.+) → (.+)$/;

/**
 * Tag der ersten Rückmeldung eines Kontakts laut Verlauf: der erste Wechsel
 * von unter „Im Gespräch“ auf „Im Gespräch“ oder weiter. null, wenn der
 * Verlauf keinen solchen Wechsel enthält.
 */
export function firstResponse(c: Contact): DateStr | null {
  for (const e of [...c.history].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const m = STATUS_LINE.exec(e.text);
    if (!m) continue;
    const from = STAGE_BY_NAME.get(m[1].trim());
    const to = STAGE_BY_NAME.get(m[2].trim());
    if (from != null && to != null && from < 2 && to >= 2) return e.date;
  }
  return null;
}

/** Rückmeldungen der Namensliste je Tag: so viele Kontakte hatten an dem Tag ihre erste Rückmeldung. */
export function responsesByDay(contacts: readonly Contact[]): Record<DateStr, number> {
  const out: Record<DateStr, number> = {};
  for (const c of contacts) {
    const d = firstResponse(c);
    if (d) out[d] = (out[d] ?? 0) + 1;
  }
  return out;
}
