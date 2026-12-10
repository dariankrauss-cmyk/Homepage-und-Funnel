/**
 * Namensliste als Akquise-Steuerung: Dringlichkeit mit nachvollziehbaren
 * Punkten, empfohlene nächste Handlung, Pipeline und wählbare Spalten.
 * Alles folgt festen Regeln aus Status, Priorität und Datum; nichts wird geraten.
 */
import { stageOf, statusName, type StatusId } from "./catalog";
import type { Contact } from "./contacts";
import { daysBetween, fmtShort, type DateStr } from "./dates";

export interface ScorePart {
  label: string;
  points: number;
}

/**
 * Dringlichkeit eines Kontakts in Punkten, mit jedem Baustein einzeln:
 * Priorität hoch 40, mittel 20; Wiedervorlage überfällig 50, heute 35;
 * Stufe „Im Gespräch“ bis „Beratung“ 25; „Follow-up notwendig“ 20; noch nicht
 * angesprochen 10; ab 14 Tagen ohne Kontakt die Hälfte der Tage (höchstens
 * 25), nie kontaktiert 12; Top-Liste 15. Dieselbe Rechnung ordnet „Wen sollte
 * ich heute kontaktieren?“.
 */
export function contactScore(c: Contact, today: DateStr): { points: number; parts: ScorePart[] } {
  const parts: ScorePart[] = [];
  const add = (label: string, points: number) => {
    if (points > 0) parts.push({ label, points });
  };
  if (c.priority === "hoch") add("Priorität hoch", 40);
  else if (c.priority === "mittel") add("Priorität mittel", 20);
  if (c.followUp) {
    if (c.followUp < today) add("Wiedervorlage überfällig", 50);
    else if (c.followUp === today) add("Wiedervorlage heute", 35);
  }
  const st = stageOf(c.status);
  if (st >= 2 && st < 5) add("Im Gespräch bis Beratung", 25);
  if (c.status === "followup") add("Follow-up notwendig", 20);
  if (c.status === "neu" || c.status === "offen") add("Noch nicht angesprochen", 10);
  if (c.lastContact) {
    const days = daysBetween(c.lastContact, today);
    if (days >= 14) add(`${days} Tage ohne Kontakt`, Math.min(25, days / 2));
  } else add("Noch nie kontaktiert", 12);
  if (c.topPartner) add("Top 25 Vertriebspartner", 15);
  else if (c.topClient) add("Top 50 Mandanten", 15);
  return { points: parts.reduce((s, p) => s + p.points, 0), parts };
}

/** Punkte als Text für Tooltips und Details, z. B. „Priorität hoch 40 · Wiedervorlage überfällig 50“. */
export const scoreWhy = (parts: readonly ScorePart[]): string =>
  parts.length ? parts.map((p) => `${p.label} ${Math.round(p.points)}`).join(" · ") : "Keine Punkte";

export interface NextAction {
  label: string;
  why: string;
  /** Überfällig oder heute fällig */
  urgent: boolean;
}

/**
 * Empfohlene nächste Handlung aus Wiedervorlage, Status und letztem Kontakt.
 * Keine Empfehlung bei Kontaktstopp, „Kein Interesse“ und frisch Gewonnenen.
 */
export function nextAction(c: Contact, today: DateStr): NextAction | null {
  if (c.stop || c.status === "nein") return null;
  if (c.followUp && c.followUp < today) return { label: "Nachfassen", why: `Wiedervorlage seit ${fmtShort(c.followUp)} fällig`, urgent: true };
  if (c.followUp === today) return { label: "Heute nachfassen", why: "Wiedervorlage heute", urgent: true };
  const since = c.lastContact ? daysBetween(c.lastContact, today) : null;
  const ago = since == null ? "ohne Datum" : since === 1 ? "vor 1 Tag" : `vor ${since} Tagen`;
  switch (c.status as StatusId) {
    case "neu":
    case "offen":
      return { label: "Erstkontakt aufnehmen", why: "Noch nicht angesprochen", urgent: false };
    case "kontaktiert":
      return since != null && since < 3
        ? { label: "Antwort abwarten", why: `Kontaktiert ${ago}`, urgent: false }
        : { label: "Nachfassen", why: `Kontaktiert ${ago}`, urgent: false };
    case "gespraech":
    case "interesse":
      return { label: "Termin vorschlagen", why: statusName(c.status), urgent: false };
    case "followup":
      return c.followUp
        ? { label: `Am ${fmtShort(c.followUp)} melden`, why: "Wiedervorlage gesetzt", urgent: false }
        : { label: "Wiedervorlage setzen", why: "Follow-up notwendig, ohne Datum", urgent: false };
    case "termin":
      return { label: "Termin vor- oder nachbereiten", why: "Termin vereinbart", urgent: false };
    case "beratung":
      return { label: "Entscheidung einholen", why: "Beratung erfolgt", urgent: false };
    case "gewonnen":
      return since != null && since < 30 ? null : { label: "Nach Empfehlungen fragen", why: `Gewonnen, letzter Kontakt ${ago}`, urgent: false };
  }
  return null;
}

/** Stufen der Pipeline, gleich den Spalten der Kanban-Ansicht. */
export const PIPE: { id: string; name: string; statuses: StatusId[] }[] = [
  { id: "neu", name: "Neu", statuses: ["neu", "offen"] },
  { id: "kontaktiert", name: "Kontaktiert", statuses: ["kontaktiert"] },
  { id: "gespraech", name: "Im Gespräch", statuses: ["gespraech", "interesse", "followup"] },
  { id: "termin", name: "Termin", statuses: ["termin"] },
  { id: "beratung", name: "Beratung", statuses: ["beratung"] },
  { id: "gewonnen", name: "Gewonnen", statuses: ["gewonnen"] },
  { id: "nein", name: "Kein Interesse", statuses: ["nein"] },
];
export type PipeId = (typeof PIPE)[number]["id"];
export const isPipeId = (v: unknown): v is PipeId => typeof v === "string" && PIPE.some((p) => p.id === v);

/** Kontakte je Stufe, ohne Kontaktstopp (der steht getrennt). */
export function pipeline(all: readonly Contact[]): { segs: { id: PipeId; name: string; count: number }[]; stopped: number; total: number } {
  const live = all.filter((c) => !c.stop);
  return {
    segs: PIPE.map((p) => ({ id: p.id, name: p.name, count: live.filter((c) => p.statuses.includes(c.status)).length })),
    stopped: all.length - live.length,
    total: all.length,
  };
}

/** Spalten der Tabelle. Der Name steht immer vorn; die übrigen sind wählbar. */
export const NPL_COLUMNS = {
  status: "Status",
  priority: "Priorität",
  next: "Nächster Schritt",
  followUp: "Wiedervorlage",
  score: "Dringlichkeit",
  potential: "Potenzial",
  reach: "Kontaktmöglichkeit",
  lastContact: "Letzter Kontakt",
} as const;
export type NplColumn = keyof typeof NPL_COLUMNS;
export const NPL_COLUMN_IDS = Object.keys(NPL_COLUMNS) as NplColumn[];
/** Standard: was für die Entscheidung „wen, was, wann“ nötig ist. */
export const DEFAULT_NPL_COLUMNS: NplColumn[] = ["status", "priority", "next", "followUp"];

export function normalizeColumns(raw: unknown): NplColumn[] {
  if (!Array.isArray(raw)) return [...DEFAULT_NPL_COLUMNS];
  return NPL_COLUMN_IDS.filter((k) => raw.includes(k));
}
