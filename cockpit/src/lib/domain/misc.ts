/**
 * „Sonstiges“ auf dem Dashboard: eigene Felder für Lebensbereiche, Notizen
 * und Überschriften. Die Angaben gehören der Person allein; sie liegen bei
 * ihren Daten (nicht in den Einstellungen) und gehen mit in Sicherung und
 * Export.
 */

export const MISC_ICONS = ["heart", "family", "money", "sport", "learn", "friends", "travel", "home", "goal", "idea", "star", "note"] as const;
export type MiscIcon = (typeof MISC_ICONS)[number];

/** So heißen die Symbole für Screenreader und in der Auswahl. */
export const MISC_ICON_NAMES: Record<MiscIcon, string> = {
  heart: "Herz", family: "Familie", money: "Geld", sport: "Sport", learn: "Buch", friends: "Freunde",
  travel: "Reise", home: "Zuhause", goal: "Ziel", idea: "Idee", star: "Stern", note: "Notiz",
};

/** Vorschläge für ein neues Feld; ein Tipp legt es an. */
export const MISC_SUGGESTIONS: readonly { title: string; icon: MiscIcon; scored: boolean }[] = [
  { title: "Gesundheit", icon: "heart", scored: true },
  { title: "Familie", icon: "family", scored: true },
  { title: "Finanzen", icon: "money", scored: true },
  { title: "Freunde", icon: "friends", scored: true },
  { title: "Sport", icon: "sport", scored: true },
  { title: "Weiterbildung", icon: "learn", scored: true },
  { title: "Freizeit", icon: "travel", scored: true },
  { title: "Notiz", icon: "note", scored: false },
];

export interface MiscField {
  id: string;
  icon: MiscIcon;
  /** Überschrift des Feldes, etwa „Gesundheit“ */
  title: string;
  /** Eigene Notiz, mehrzeilig */
  note: string;
  /** Skala 0 bis 10, etwa wie zufrieden jemand mit dem Bereich ist; null: ohne Skala */
  score: number | null;
}

export interface MiscBoard {
  /** Eigene Überschrift des Widgets; leer heißt es „Sonstiges“. */
  title: string;
  fields: MiscField[];
}

export const MISC_LIMITS = { title: 40, fieldTitle: 60, note: 1000, fields: 24 } as const;
export const MISC_DEFAULT_TITLE = "Sonstiges";
export const SCORE_MAX = 10;

export const emptyMisc = (): MiscBoard => ({ title: "", fields: [] });
export const miscTitle = (b: MiscBoard): string => b.title || MISC_DEFAULT_TITLE;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
/** Eine Zeile: Leerraum zusammengefasst, Länge begrenzt. */
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Mehrzeiliger Text: Zeilenumbrüche bleiben, Länge begrenzt. */
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
const ID = /^[A-Za-z0-9-]{1,40}$/;

/** Skala auf ganze Zahlen 0 bis 10; alles andere heißt: ohne Skala. */
export function cleanScore(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(SCORE_MAX, Math.max(0, Math.round(n))) : null;
}

/** Ein Feld prüfen. Ohne Kennung oder Überschrift gibt es kein Feld. */
export function normalizeMiscField(raw: unknown): MiscField | null {
  const o = obj(raw);
  const id = typeof o.id === "string" && ID.test(o.id) ? o.id : null;
  const title = line(o.title, MISC_LIMITS.fieldTitle);
  if (!id || !title) return null;
  const icon = (MISC_ICONS as readonly unknown[]).includes(o.icon) ? (o.icon as MiscIcon) : "note";
  return { id, icon, title, note: text(o.note, MISC_LIMITS.note), score: cleanScore(o.score) };
}

/** Gespeicherten Stand lesen: nur gültige Felder, jede Kennung einmal, höchstens 24. */
export function normalizeMisc(raw: unknown): MiscBoard {
  const o = obj(raw);
  const seen = new Set<string>();
  const fields: MiscField[] = [];
  for (const r of Array.isArray(o.fields) ? o.fields : []) {
    const f = normalizeMiscField(r);
    if (!f || seen.has(f.id) || fields.length >= MISC_LIMITS.fields) continue;
    seen.add(f.id);
    fields.push(f);
  }
  return { title: line(o.title, MISC_LIMITS.title), fields };
}

export const newMiscId = (): string => globalThis.crypto.randomUUID();

/**
 * Feld anlegen oder ändern (gleiche Kennung). Ein neues Feld kommt ans Ende,
 * mit at an diese Stelle (so stellt „Rückgängig“ ein gelöschtes Feld an
 * seinen Platz zurück). Ohne Überschrift oder über der Grenze bleibt alles,
 * wie es ist.
 */
export function withMiscField(b: MiscBoard, f: MiscField, at?: number): MiscBoard {
  const clean = normalizeMiscField(f);
  if (!clean) return b;
  const i = b.fields.findIndex((x) => x.id === clean.id);
  if (i >= 0) {
    const fields = [...b.fields];
    fields[i] = clean;
    return { ...b, fields };
  }
  if (b.fields.length >= MISC_LIMITS.fields) return b;
  const fields = [...b.fields];
  fields.splice(at == null ? fields.length : Math.max(0, Math.min(fields.length, at)), 0, clean);
  return { ...b, fields };
}

export const withoutMiscField = (b: MiscBoard, id: string): MiscBoard => ({ ...b, fields: b.fields.filter((f) => f.id !== id) });
export const withMiscTitle = (b: MiscBoard, title: string): MiscBoard => ({ ...b, title: line(title, MISC_LIMITS.title) });

/**
 * Sicherung einlesen: Felder der Sicherung gelten je Kennung, eigene Felder
 * bleiben; die Überschrift der Sicherung gilt, wenn sie eine hat.
 */
export function mergeMisc(current: MiscBoard, incoming: MiscBoard): MiscBoard {
  let out: MiscBoard = { ...current, title: incoming.title || current.title };
  for (const f of incoming.fields) out = withMiscField(out, f);
  return out;
}

/** Wie viele Angaben ein Stand enthält: Felder und eine eigene Überschrift. */
export const miscCount = (b: MiscBoard): number => b.fields.length + (b.title ? 1 : 0);
