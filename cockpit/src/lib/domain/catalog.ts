/**
 * Feste Kataloge: Kategorien, Bereiche, Kanäle, Status. Übernommen aus dem
 * Prototyp, die Schlüssel sind unverändert, damit Sicherungen passen.
 */

export type CategoryId = "business" | "gesundheit" | "entwicklung" | "routine";
export type AreaId = "input" | "output" | "personal";
export type TaskKind = "check" | "count";
export type ChannelId = "online" | "offline" | "ttv" | "calls";
export type StatusId =
  | "neu" | "offen" | "kontaktiert" | "gespraech" | "interesse"
  | "followup" | "termin" | "beratung" | "gewonnen" | "nein";
export type PotentialId = "mandant" | "vp" | "eg" | "offen";
export type PriorityId = "hoch" | "mittel" | "niedrig";

export const CATEGORIES: Record<CategoryId, { name: string; color: string }> = {
  business: { name: "Business", color: "var(--gold)" },
  gesundheit: { name: "Gesundheit", color: "var(--teal)" },
  entwicklung: { name: "Entwicklung", color: "var(--ink2)" },
  routine: { name: "Routinen", color: "var(--faint)" },
};
export const CATEGORY_ORDER: CategoryId[] = ["business", "gesundheit", "entwicklung", "routine"];

export const AREAS: Record<AreaId, { name: string; desc: string }> = {
  input: { name: "Input", desc: "Akquise, Calls, Aktivitäten" },
  output: { name: "Output", desc: "Termine, Mandanten, Vertriebspartner, Umsatz" },
  personal: { name: "Personal", desc: "Gesundheit, Routinen, Disziplin, Weiterbildung" },
};

/** Akquisekanäle: Aktivität und zugeordnete Termine teilen sich diese Schlüssel. */
export const CHANNELS: { id: ChannelId; name: string }[] = [
  { id: "online", name: "Online" },
  { id: "offline", name: "Offline" },
  { id: "ttv", name: "TTV" },
  { id: "calls", name: "Calls" },
];

export const STATUSES: { id: StatusId; name: string; stage: number }[] = [
  { id: "neu", name: "Neu", stage: 0 },
  { id: "offen", name: "Noch nicht kontaktiert", stage: 0 },
  { id: "kontaktiert", name: "Kontaktiert", stage: 1 },
  { id: "gespraech", name: "Im Gespräch", stage: 2 },
  { id: "interesse", name: "Interesse vorhanden", stage: 2 },
  { id: "followup", name: "Follow-up notwendig", stage: 2 },
  { id: "termin", name: "Termin vereinbart", stage: 3 },
  { id: "beratung", name: "Beratung erfolgt", stage: 4 },
  { id: "gewonnen", name: "Gewonnen", stage: 5 },
  { id: "nein", name: "Kein Interesse", stage: -1 },
];
const STATUS_BY_ID = new Map(STATUSES.map((s) => [s.id, s]));
export const isStatus = (v: unknown): v is StatusId => typeof v === "string" && STATUS_BY_ID.has(v as StatusId);
export const stageOf = (id: string): number => STATUS_BY_ID.get(id as StatusId)?.stage ?? 0;
export const statusName = (id: string): string => STATUS_BY_ID.get(id as StatusId)?.name ?? id;

export const POTENTIALS: { id: PotentialId; name: string }[] = [
  { id: "mandant", name: "Mandant" },
  { id: "vp", name: "Vertriebspartner" },
  { id: "eg", name: "Empfehlungsgeber" },
  { id: "offen", name: "Noch offen" },
];
export const PRIORITIES: { id: PriorityId; name: string }[] = [
  { id: "hoch", name: "Hoch" },
  { id: "mittel", name: "Mittel" },
  { id: "niedrig", name: "Niedrig" },
];
export const PROXIMITY = ["A", "B", "C"] as const;
