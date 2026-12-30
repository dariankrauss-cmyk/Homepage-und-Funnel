/**
 * Abschluss: was aus einem Termin wird. Zwei feste Felder (intern `clients`
 * und `partners`, ab Werk „Mandanten“ und „Vertriebspartner“) und bis zu
 * vier eigene Felder. Weil jeder Vertrieb eigene Begriffe hat, legt jede
 * Person die Namen selbst fest und kann sie jederzeit ändern. Die Namen
 * gelten überall im Cockpit; die gezählten Werte hängen an der Kennung und
 * bleiben, wenn sich ein Name ändert.
 *
 * In der Leistungskette zählt das erste feste Feld als „Abschlüsse“. Eigene
 * Felder zählen für sich, etwa Policen oder Empfehlungen.
 */

export type ClosingKey = "clients" | "partners";
export const CLOSING_KEYS: readonly ClosingKey[] = ["clients", "partners"];

/** Namen ab Werk. */
export const CLOSING_DEFAULTS: Record<ClosingKey, string> = { clients: "Mandanten", partners: "Vertriebspartner" };

/** name: Zeichen je Name; extra: eigene Felder; removed: gemerkte entfernte Felder */
export const CLOSING_LIMITS = { name: 32, extra: 4, removed: 12 } as const;

/** Vorschläge für Namen; ein Tipp übernimmt den Namen. */
export const CLOSING_SUGGESTIONS: readonly string[] = ["Kunden", "Verträge", "Policen", "Aufträge", "Empfehlungen", "Finanzierungen"];

export interface ClosingField {
  id: string;
  name: string;
}

export interface ClosingSetup {
  /** Eigene Namen der festen Felder; fehlt einer, gilt der Name ab Werk. */
  names: Partial<Record<ClosingKey, string>>;
  /** Eigene Felder in der Reihenfolge, in der sie angelegt wurden. */
  extra: ClosingField[];
  /**
   * Zuletzt entfernte eigene Felder, das jüngste zuerst. Ihre Werte stehen
   * weiter in den Tagen; legt jemand wieder ein Feld mit demselben Namen an,
   * bekommt es die alte Kennung und damit die alten Werte zurück.
   */
  removed: ClosingField[];
}

export const emptyClosing = (): ClosingSetup => ({ names: {}, extra: [], removed: [] });

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
/** Ein Name: eine Zeile, Leerraum zusammengefasst, Länge begrenzt. */
export const cleanName = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, CLOSING_LIMITS.name) : "";
const ID = /^[A-Za-z0-9-]{1,40}$/;
export const isClosingId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const same = (a: string, b: string) => a.toLocaleLowerCase("de") === b.toLocaleLowerCase("de");

/** Liste von Feldern lesen: gültige Kennung und Name, jede Kennung einmal, höchstens `max`. */
function fieldList(raw: unknown, max: number, seen: Set<string>): ClosingField[] {
  const out: ClosingField[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    const f = obj(r);
    const name = cleanName(f.name);
    if (!isClosingId(f.id) || !name || seen.has(f.id) || out.length >= max) continue;
    seen.add(f.id);
    out.push({ id: f.id, name });
  }
  return out;
}

/**
 * Name, der unter `used` noch frei ist: sonst mit Zähler, „Policen (2)“.
 * Kommt nur bei zusammengeführten Ständen vor, etwa zwei Geräten mit je einem
 * Feld „Policen“. So bleiben beide Felder samt Werten sichtbar.
 */
function uniqueName(name: string, used: Set<string>): string {
  const key = (v: string) => v.toLocaleLowerCase("de");
  if (!used.has(key(name))) return name;
  for (let i = 2; ; i++) {
    const tag = ` (${i})`;
    const v = `${name.slice(0, CLOSING_LIMITS.name - tag.length).trimEnd()}${tag}`;
    if (!used.has(key(v))) return v;
  }
}

/** Gespeicherten Stand lesen: nur gültige Namen, jeder Name und jede Kennung einmal, höchstens vier eigene Felder. */
export function normalizeClosing(raw: unknown): ClosingSetup {
  const o = obj(raw);
  const n = obj(o.names);
  const used = new Set<string>();
  const take = (v: string) => {
    const u = uniqueName(v, used);
    used.add(u.toLocaleLowerCase("de"));
    return u;
  };
  const names: Partial<Record<ClosingKey, string>> = {};
  for (const k of CLOSING_KEYS) {
    const v = take(cleanName(n[k]) || CLOSING_DEFAULTS[k]);
    if (v !== CLOSING_DEFAULTS[k]) names[k] = v;
  }
  const seen = new Set<string>();
  const extra = fieldList(o.extra, CLOSING_LIMITS.extra, seen).map((f) => ({ ...f, name: take(f.name) }));
  // Ein entferntes Feld, das zugleich aktiv ist, zählt als aktiv.
  const removed = fieldList(o.removed, CLOSING_LIMITS.removed, seen);
  return { names, extra, removed };
}

/** Name eines festen Felds, wie er gerade gilt. */
export const closingName = (c: ClosingSetup | undefined, key: ClosingKey): string => c?.names[key] || CLOSING_DEFAULTS[key];

/** Alle Felder in der Reihenfolge der Anzeige: die festen, dann die eigenen. */
export function closingFields(c: ClosingSetup | undefined): { id: string; name: string; fixed: boolean }[] {
  return [
    ...CLOSING_KEYS.map((k) => ({ id: k as string, name: closingName(c, k), fixed: true })),
    ...(c?.extra ?? []).map((f) => ({ ...f, fixed: false })),
  ];
}

/** Ist der Name schon an ein anderes Feld vergeben? Groß- und Kleinschreibung zählen nicht. */
export function nameTaken(c: ClosingSetup, name: string, except: string): boolean {
  const v = cleanName(name);
  return closingFields(c).some((f) => f.id !== except && same(f.name, v));
}

/** Neuer Name für ein festes Feld. Leer heißt: wieder der Name ab Werk. Doppelte Namen bleiben aus. */
export function withClosingName(c: ClosingSetup, key: ClosingKey, name: string): ClosingSetup {
  const v = cleanName(name);
  if (nameTaken(c, v || CLOSING_DEFAULTS[key], key)) return c;
  const names = { ...c.names };
  if (!v || v === CLOSING_DEFAULTS[key]) delete names[key];
  else names[key] = v;
  return { ...c, names };
}

export const newClosingId = (): string => `x${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

/**
 * Eigenes Feld anlegen oder an seinen alten Platz zurückholen (Rückgängig).
 * Ohne Namen, mit doppeltem Namen oder über der Grenze bleibt alles, wie es ist.
 */
export function withExtraField(c: ClosingSetup, field: ClosingField, at?: number): ClosingSetup {
  const name = cleanName(field.name);
  if (!isClosingId(field.id) || !name || c.extra.some((f) => f.id === field.id)) return c;
  if (c.extra.length >= CLOSING_LIMITS.extra || nameTaken(c, name, field.id)) return c;
  const extra = [...c.extra];
  extra.splice(at == null ? extra.length : Math.max(0, Math.min(at, extra.length)), 0, { id: field.id, name });
  return { ...c, extra, removed: c.removed.filter((f) => f.id !== field.id) };
}

/**
 * Entferntes Feld mit diesem Namen (Groß- und Kleinschreibung zählen nicht).
 * Wer es wieder anlegt, bekommt die alte Kennung und damit die gezählten Werte zurück.
 */
export function revivable(c: ClosingSetup, name: string): ClosingField | undefined {
  const v = cleanName(name);
  return v ? c.removed.find((f) => same(f.name, v)) : undefined;
}

/** Eigenes Feld umbenennen. Leer oder doppelt: der alte Name bleibt. */
export function renamedExtra(c: ClosingSetup, id: string, name: string): ClosingSetup {
  const v = cleanName(name);
  if (!v || nameTaken(c, v, id)) return c;
  return { ...c, extra: c.extra.map((f) => (f.id === id ? { ...f, name: v } : f)) };
}

/**
 * Eigenes Feld entfernen. Die gezählten Werte bleiben in den Tagen stehen;
 * kommt das Feld zurück (Rückgängig oder gleicher Name), sind sie wieder da.
 */
export function withoutExtra(c: ClosingSetup, id: string): ClosingSetup {
  const gone = c.extra.find((f) => f.id === id);
  if (!gone) return c;
  return {
    ...c,
    extra: c.extra.filter((f) => f.id !== id),
    removed: [gone, ...c.removed.filter((f) => f.id !== id)].slice(0, CLOSING_LIMITS.removed),
  };
}

/**
 * Sicherung einlesen: Namen der Sicherung gelten je Feld, eigene Felder
 * kommen je Kennung dazu (die Sicherung gewinnt beim Namen), bis zur Grenze.
 * Gemerkte entfernte Felder beider Seiten bleiben gemerkt.
 */
export function mergeClosing(current: ClosingSetup, incoming: ClosingSetup): ClosingSetup {
  let out: ClosingSetup = { names: { ...current.names, ...incoming.names }, extra: [...current.extra], removed: [] };
  const spill: ClosingField[] = [];
  for (const f of incoming.extra) {
    const i = out.extra.findIndex((x) => x.id === f.id);
    if (i >= 0) out = { ...out, extra: out.extra.map((x, j) => (j === i ? { ...x, name: f.name } : x)) };
    else if (out.extra.length < CLOSING_LIMITS.extra) out = { ...out, extra: [...out.extra, f] };
    // Kein Platz mehr: gemerkt wie ein entferntes Feld, damit seine Werte erreichbar bleiben.
    else spill.push(f);
  }
  return normalizeClosing({ ...out, removed: [...spill, ...current.removed, ...incoming.removed] });
}

/** Angaben, die von den Werkseinstellungen abweichen (für die Übersicht beim Einlesen). */
export const closingCount = (c: ClosingSetup): number => Object.keys(c.names).length + c.extra.length;
