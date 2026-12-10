/**
 * Persönliches Profil: Angaben zur eigenen Person, die nur du siehst.
 *
 * Oben steht die Visitenkarte (Name, Tätigkeit, Unternehmen). Alles Weitere
 * steht in Bereichen (Widgets). Welche Bereiche erscheinen und in welcher
 * Reihenfolge, entscheidet jede Person selbst; ausgeblendete Bereiche behalten
 * ihre Angaben. Gespeichert wird im Datensatz dieses Geräts, mit Sicherung und
 * Export. Für den späteren Geräteabgleich ist das Profil ein Datensatz
 * („profile“), der wie die Rückblicke verschlüsselt übertragen wird.
 */
import { daysBetween, isDateStr, MONTHS, parseDate, type DateStr } from "./dates";
import type { TemplateId } from "./templates";

export type ProfileWidgetId = "kontakt" | "beruf" | "zulassung" | "online" | "ziele" | "persoenlich" | "notizen";

/**
 * text: eine Zeile; long: mehrzeilig; date: Datum; email, tel, url, social:
 * eine Zeile, die als Link erscheint, wenn sie gültig ist.
 */
export type FieldKind = "text" | "long" | "date" | "email" | "tel" | "url" | "social";

interface FieldDef {
  id: string;
  label: string;
  kind: FieldKind;
  /** null: gehört zur Visitenkarte, nicht zu einem Bereich */
  widget: ProfileWidgetId | null;
  max: number;
  autoComplete?: string;
  placeholder?: string;
}

export const PROFILE_FIELDS = [
  // Visitenkarte
  { id: "firstName", label: "Vorname", kind: "text", widget: null, max: 60, autoComplete: "given-name" },
  { id: "lastName", label: "Nachname", kind: "text", widget: null, max: 60, autoComplete: "family-name" },
  { id: "role", label: "Tätigkeit", kind: "text", widget: null, max: 80, autoComplete: "organization-title", placeholder: "z. B. Finanzberatung" },
  { id: "company", label: "Unternehmen", kind: "text", widget: null, max: 120, autoComplete: "organization" },
  // Kontaktdaten
  { id: "email", label: "E-Mail", kind: "email", widget: "kontakt", max: 120, autoComplete: "email" },
  { id: "phone", label: "Telefon", kind: "tel", widget: "kontakt", max: 40, autoComplete: "tel" },
  { id: "street", label: "Straße und Hausnummer", kind: "text", widget: "kontakt", max: 120, autoComplete: "street-address" },
  { id: "zip", label: "PLZ", kind: "text", widget: "kontakt", max: 10, autoComplete: "postal-code" },
  { id: "city", label: "Ort", kind: "text", widget: "kontakt", max: 80, autoComplete: "address-level2" },
  { id: "website", label: "Website", kind: "url", widget: "kontakt", max: 200, autoComplete: "url", placeholder: "z. B. www.beispiel.de" },
  // Beruf und Karriere
  { id: "position", label: "Position oder Karrierestufe", kind: "text", widget: "beruf", max: 80 },
  { id: "since", label: "Tätig seit", kind: "date", widget: "beruf", max: 10 },
  { id: "leader", label: "Führungskraft oder Mentor", kind: "text", widget: "beruf", max: 80 },
  { id: "focus", label: "Schwerpunkte", kind: "text", widget: "beruf", max: 200, placeholder: "z. B. Altersvorsorge, Baufinanzierung" },
  // Zulassungen (die Erlaubnisse stehen getrennt in PERMITS)
  { id: "register", label: "Registrierungsnummer im Vermittlerregister", kind: "text", widget: "zulassung", max: 40, placeholder: "D-…" },
  { id: "chamber", label: "Zuständige IHK", kind: "text", widget: "zulassung", max: 80 },
  { id: "qualifications", label: "Qualifikationen und Weiterbildungen", kind: "long", widget: "zulassung", max: 2000 },
  // Online-Profile: Adresse oder @Name
  { id: "linkedin", label: "LinkedIn", kind: "social", widget: "online", max: 200 },
  { id: "xing", label: "Xing", kind: "social", widget: "online", max: 200 },
  { id: "instagram", label: "Instagram", kind: "social", widget: "online", max: 200 },
  { id: "facebook", label: "Facebook", kind: "social", widget: "online", max: 200 },
  { id: "tiktok", label: "TikTok", kind: "social", widget: "online", max: 200 },
  { id: "youtube", label: "YouTube", kind: "social", widget: "online", max: 200 },
  // Ziele und Motivation
  { id: "why", label: "Mein Warum", kind: "long", widget: "ziele", max: 2000, placeholder: "Wofür machst du das?" },
  { id: "vision", label: "Wo ich in fünf Jahren stehe", kind: "long", widget: "ziele", max: 2000 },
  { id: "strengths", label: "Meine Stärken", kind: "long", widget: "ziele", max: 2000 },
  { id: "growth", label: "Woran ich arbeite", kind: "long", widget: "ziele", max: 2000 },
  // Persönliches
  { id: "birthday", label: "Geburtstag", kind: "date", widget: "persoenlich", max: 10, autoComplete: "bday" },
  { id: "about", label: "Über mich", kind: "long", widget: "persoenlich", max: 2000, placeholder: "Kurzprofil, etwa für Signatur oder Social Media" },
  { id: "interests", label: "Interessen", kind: "text", widget: "persoenlich", max: 200 },
  // Private Notizen
  { id: "notes", label: "Private Notizen", kind: "long", widget: "notizen", max: 20000 },
] as const satisfies readonly FieldDef[];

export type ProfileFieldId = (typeof PROFILE_FIELDS)[number]["id"];
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/** Erlaubnisse nach der Gewerbeordnung, für Finanz- und Immobilienvermittlung. */
export const PERMITS = [
  { id: "34c", label: "§ 34c GewO", what: "Immobilien, Darlehen, Bauträger" },
  { id: "34d", label: "§ 34d GewO", what: "Versicherungen" },
  { id: "34f", label: "§ 34f GewO", what: "Finanzanlagen" },
  { id: "34h", label: "§ 34h GewO", what: "Honorar-Finanzanlagenberatung" },
  { id: "34i", label: "§ 34i GewO", what: "Immobiliardarlehen" },
] as const;
export type PermitId = (typeof PERMITS)[number]["id"];
const PERMIT_IDS: readonly string[] = PERMITS.map((p) => p.id);

/** Leere Angaben fehlen. */
export type Profile = Partial<Record<ProfileFieldId, string>> & { permits?: PermitId[] };

export const PROFILE_WIDGETS: Record<ProfileWidgetId, { name: string; desc: string }> = {
  kontakt: { name: "Kontaktdaten", desc: "E-Mail, Telefon, Anschrift, Website" },
  beruf: { name: "Beruf und Karriere", desc: "Position, Tätig seit, Führungskraft, Schwerpunkte" },
  zulassung: { name: "Zulassungen", desc: "Erlaubnisse, Registernummer, IHK, Qualifikationen" },
  online: { name: "Online-Profile", desc: "LinkedIn, Xing, Instagram, Facebook, TikTok, YouTube" },
  ziele: { name: "Ziele und Motivation", desc: "Dein Warum, Vision, Stärken, Entwicklung" },
  persoenlich: { name: "Persönliches", desc: "Geburtstag, Über mich, Interessen" },
  notizen: { name: "Private Notizen", desc: "Freier Text nur für dich" },
};
export const PROFILE_WIDGET_IDS = Object.keys(PROFILE_WIDGETS) as ProfileWidgetId[];

export const fieldsOf = (widget: ProfileWidgetId | null): readonly ProfileField[] => PROFILE_FIELDS.filter((f) => f.widget === widget);
export const fieldDef = (id: ProfileFieldId): ProfileField => PROFILE_FIELDS.find((f) => f.id === id)!;

/** Prüft gelesene Angaben. Text wird nur gekürzt, nicht getrimmt: Getrimmt wird beim Übernehmen eines Felds. */
export function normalizeProfile(raw: unknown): Profile {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Profile = {};
  for (const f of PROFILE_FIELDS) {
    const v = o[f.id];
    if (typeof v !== "string" || !v.trim()) continue;
    if (f.kind === "date" && !isDateStr(v)) continue;
    out[f.id] = v.slice(0, f.max);
  }
  if (Array.isArray(o.permits)) {
    const permits = PERMITS.map((p) => p.id).filter((id) => (o.permits as unknown[]).includes(id));
    if (permits.length) out.permits = permits;
  }
  return out;
}

/** Eine Angabe setzen; leerer Text entfernt sie. */
export function withField(p: Profile, id: ProfileFieldId, value: string): Profile {
  const f = fieldDef(id);
  const v = value.trim().slice(0, f.max);
  const out = { ...p };
  if (!v || (f.kind === "date" && !isDateStr(v))) delete out[id];
  else out[id] = v;
  return out;
}

export function withPermits(p: Profile, permits: readonly string[]): Profile {
  const out = { ...p };
  const list = PERMITS.map((x) => x.id).filter((id) => permits.includes(id));
  if (list.length) out.permits = list;
  else delete out.permits;
  return out;
}

export const isPermit = (v: unknown): v is PermitId => typeof v === "string" && PERMIT_IDS.includes(v);

/** Wie viele Angaben ein Bereich enthält (Erlaubnisse zählen als eine). */
export function filledIn(p: Profile, widget: ProfileWidgetId | null): number {
  const n = fieldsOf(widget).filter((f) => p[f.id]).length;
  return n + (widget === "zulassung" && p.permits?.length ? 1 : 0);
}

export const fullName = (p: Profile): string => [p.firstName, p.lastName].filter(Boolean).join(" ").trim();

/** Initialen für das Profilzeichen: erster Buchstabe von Vor- und Nachname. */
export function initials(p: Profile): string {
  const first = (s?: string) => (s ? Array.from(s.trim())[0] ?? "" : "");
  return (first(p.firstName) + first(p.lastName)).toUpperCase();
}

// ---------- Bereiche (Widgets) ----------

export interface WidgetState {
  id: ProfileWidgetId;
  hidden: boolean;
}

/** Vorschlag je Tätigkeit: diese Bereiche sichtbar, in dieser Reihenfolge. */
const SUGGESTED: Record<TemplateId | "none", ProfileWidgetId[]> = {
  none: ["kontakt", "beruf", "ziele"],
  finanzberater: ["kontakt", "beruf", "zulassung", "ziele"],
  vertrieb: ["kontakt", "beruf", "ziele"],
  unternehmer: ["kontakt", "beruf", "ziele"],
  selbststaendig: ["kontakt", "beruf", "ziele"],
  creator: ["kontakt", "online", "ziele"],
  personal: ["persoenlich", "ziele", "notizen"],
  individuell: ["kontakt", "beruf", "ziele"],
};

export function suggestedWidgets(template: TemplateId | null): WidgetState[] {
  const shown = SUGGESTED[template ?? "none"] ?? SUGGESTED.none;
  return [
    ...shown.map((id) => ({ id, hidden: false })),
    ...PROFILE_WIDGET_IDS.filter((id) => !shown.includes(id)).map((id) => ({ id, hidden: true })),
  ];
}

/**
 * Gespeicherte Anordnung prüfen. null heißt: noch nicht angepasst, es gilt der
 * Vorschlag zur Tätigkeit. Unbekannte Bereiche fallen weg, fehlende (etwa aus
 * einer neueren Fassung) kommen ausgeblendet ans Ende.
 */
export function normalizeWidgets(raw: unknown): WidgetState[] | null {
  if (!Array.isArray(raw)) return null;
  const out: WidgetState[] = [];
  for (const r of raw as unknown[]) {
    const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
    const id = o.id as ProfileWidgetId;
    if (PROFILE_WIDGET_IDS.includes(id) && !out.some((w) => w.id === id)) out.push({ id, hidden: o.hidden === true });
  }
  for (const id of PROFILE_WIDGET_IDS) if (!out.some((w) => w.id === id)) out.push({ id, hidden: true });
  return out;
}

export function moveWidget(list: readonly WidgetState[], from: number, to: number): WidgetState[] {
  const out = [...list];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

export const setWidgetHidden = (list: readonly WidgetState[], id: ProfileWidgetId, hidden: boolean): WidgetState[] =>
  list.map((w) => (w.id === id ? { ...w, hidden } : w));

// ---------- Anzeige ----------

const HANDLE = /^@?([A-Za-z0-9._-]{1,60})$/;
const SOCIAL_BASE: Partial<Record<ProfileFieldId, (h: string) => string>> = {
  linkedin: (h) => `https://www.linkedin.com/in/${h}`,
  xing: (h) => `https://www.xing.com/profile/${h}`,
  instagram: (h) => `https://www.instagram.com/${h}`,
  facebook: (h) => `https://www.facebook.com/${h}`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  youtube: (h) => `https://www.youtube.com/@${h}`,
};

function webUrl(v: string): string | null {
  const s = v.trim();
  if (/\s/.test(s)) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : /^[^/@:]+\.[a-z]{2,}(\/.*)?$/i.test(s) ? `https://${s}` : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Link zu einer Angabe: nur https/http, mailto und tel, nie etwas anderes.
 * Ein @Name bei Online-Profilen wird zur Profiladresse der Plattform.
 */
export function profileLink(id: ProfileFieldId, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const kind = fieldDef(id).kind;
  if (kind === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : null;
  if (kind === "tel") {
    const digits = v.replace(/[^\d+]/g, "");
    return digits.replace(/\D/g, "").length >= 5 ? `tel:${digits}` : null;
  }
  if (kind === "url") return webUrl(v);
  if (kind === "social") {
    // Eine Adresse erkennt man am Schema, an „www.“ oder an einem Pfad. Alles
    // andere ist ein Name auf der Plattform, auch mit Punkt („mara.beispiel“).
    if (/^(https?:\/\/|www\.)/i.test(v) || v.includes("/")) return webUrl(v);
    const m = HANDLE.exec(v);
    const base = SOCIAL_BASE[id];
    return m && base ? base(m[1]) : null;
  }
  return null;
}

/** „12. Mai 1990“ */
export function fmtDate(s: DateStr): string {
  const d = parseDate(s);
  return `${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Dauer seit einem Datum in ganzen Jahren oder Monaten: „seit 5 Jahren“, „seit 7 Monaten“. */
export function sinceLabel(since: DateStr, today: DateStr): string | null {
  if (!isDateStr(since) || daysBetween(since, today) < 0) return null;
  const a = parseDate(since);
  const b = parseDate(today);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  if (months >= 12) {
    const y = Math.floor(months / 12);
    return `seit ${y} ${y === 1 ? "Jahr" : "Jahren"}`;
  }
  if (months >= 1) return `seit ${months} ${months === 1 ? "Monat" : "Monaten"}`;
  return "seit diesem Monat";
}
