/**
 * Erkenntnisse: was die eigenen Daten zeigen, kurz und mit Kennzeichnung.
 *
 * Regeln:
 * - Höchstens zwei kurze Sätze je Erkenntnis, die Zahlen stehen darin.
 * - „Beleg“: direkt gemessen (Zählungen, Summen, Quoten mit genug Grundlage).
 *   „Vermutung“: Hochrechnung, Umrechnung in Euro oder ein Zusammenhang, der
 *   aus den Zahlen folgt, aber nicht sicher ist.
 * - Fehlen Daten, gibt es keine Erkenntnis statt einer geratenen.
 */
import { CATEGORIES, CATEGORY_ORDER } from "./catalog";
import { chain, monthNeed, STEP_LABELS, type Chain, type StepKey } from "./chain";
import { overdueFollowUps, type Contact } from "./contacts";
import { addDays, monthKey, parseDate, range, type DateStr } from "./dates";
import { eur, num, num1, pct, pct1 } from "./format";
import { briefing } from "./briefing";
import { channelSuccess, countedDays, fmtPerDay, forecastMonth, negativeTrends, SCORE_WINDOW } from "./intelligence";
import { countsFrom, perfOver, sumActivity, sumOutcome, type Ledger } from "./performance";
import { stageConversion, type Goals } from "./quotas";
import { CHANNELS } from "./catalog";

export type InsightKind = "potential" | "goal" | "bottleneck" | "weakness" | "strength" | "trend" | "action" | "hint";
export type Evidence = "beleg" | "vermutung";

export interface SmartInsight {
  id: string;
  kind: InsightKind;
  tone: "good" | "warn" | "bad" | "info";
  /** Kurze Überschrift */
  title: string;
  /** Höchstens zwei kurze Sätze */
  text: string;
  evidence: Evidence;
  /** Grundlage und Rechenweg für die Expertenansicht */
  basis: string;
  /** Wohin die passende Handlung führt */
  href?: string;
  /** Kennzahl für die große Anzeige, z. B. „≈ 2.760 €“ mit Beschriftung */
  figure?: { value: string; label: string };
  /** Kurzfassung neben der Kennzahl, ohne den Teil, den die Kennzahl schon sagt */
  short?: string;
  /** Reihenfolge innerhalb der Art, z. B. Euro-Wirkung */
  weight: number;
}

export interface Smart {
  /** Größtes Verbesserungspotenzial, null ohne Grundlage */
  potential: SmartInsight | null;
  /** Alle Erkenntnisse in der Reihenfolge, in der sie gelesen werden sollten */
  insights: SmartInsight[];
  /** Die drei wichtigsten nächsten Schritte */
  actions: SmartInsight[];
  /** Die Leistungskette, aus der Potenzial und Engpass stammen */
  chain: Chain;
}

export const KIND_LABEL: Record<InsightKind, string> = {
  potential: "Größtes Potenzial", goal: "Zielabweichung", bottleneck: "Engpass", weakness: "Schwäche",
  strength: "Stärke", trend: "Entwicklung", action: "Nächster Schritt", hint: "Hinweis",
};

/** Eine Nachkommastelle, ganze Zahlen ohne „,0“. */
const n1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? num(r) : num1(r);
};

const STEP_HREF: Record<StepKey, string> = {
  attempts: "/cockpit/tag", responses: "/cockpit/npl", appointments: "/cockpit/npl", clients: "/cockpit/npl", revenue: "/cockpit/auswertung",
};

/** Größtes Potenzial aus der Leistungskette; sonst warme Kontakte oder der stärkste Kanal. */
function potentialOf(c: Chain, contacts: readonly Contact[], L: Ledger, today: DateStr): SmartInsight | null {
  const s = c.steps.find((x) => x.key === c.leak);
  if (s && s.gap != null && s.gapEur != null) {
    const money = `Das entspricht rund ${eur(s.gapEur)} Umsatz.`;
    const rate = s.rate ?? 0;
    const base = s.base ?? 0;
    const value = s.value ?? 0;
    const texts: Record<StepKey, [string, string, string]> = {
      attempts: ["Kontaktversuche unter Soll", `${num(Math.round(s.gap))} fehlen zum Soll (${num(value)} von ${num(value + Math.round(s.gap))}).`, money],
      responses: ["Weniger Rückmeldungen als üblich", `${pct1(rate)} statt üblich ${pct1(base)}: ${n1(s.gap)} Rückmeldungen weniger.`, money],
      appointments: ["Terminquote unter deinem Schnitt", `${pct1(rate)} statt üblich ${pct1(base)}: ${n1(s.gap)} Termine weniger.`, money],
      clients: ["Abschlussquote unter deinem Schnitt", `${pct1(rate)} statt üblich ${pct1(base)}: ${n1(s.gap)} Abschlüsse weniger.`, money],
      revenue: ["Kleinere Abschlüsse als üblich", `${eur(rate)} je Abschluss statt üblich ${eur(base)}.`, `Das sind ${eur(s.gap)} weniger Umsatz.`],
    };
    const [title, short, second] = texts[s.key];
    return {
      id: `potential-${s.key}`, kind: "potential", tone: "warn", title, text: `${short} ${second}`, short,
      // Die Lücke ist gemessen, der Euro-Betrag eine Umrechnung mit deinen Quoten.
      evidence: "vermutung",
      basis: [s.rateBasis, s.gapWhy, "Euro über deine Quoten der 90 Tage vor dem Zeitraum."].filter(Boolean).join(" "),
      href: STEP_HREF[s.key], weight: s.gapEur,
      figure: { value: `≈ ${eur(s.gapEur)}`, label: "Umsatz-Potenzial im Zeitraum" },
    };
  }
  const od = overdueFollowUps(contacts, today).length;
  if (od) {
    return {
      id: "potential-followups", kind: "potential", tone: "warn", title: "Warme Kontakte warten",
      text: `${num(od)} Wiedervorlage${od === 1 ? " ist" : "n sind"} überfällig. Diese Kontakte kennen dich schon.`,
      evidence: "beleg", basis: "Kontakte mit Wiedervorlage vor heute, ohne „Kein Interesse“ und Kontaktstopp.",
      href: "/cockpit/npl", weight: 0,
      figure: { value: num(od), label: od === 1 ? "überfällige Wiedervorlage" : "überfällige Wiedervorlagen" },
    };
  }
  const ch = channelSuccess(L, today).filter((x) => x.per100 != null);
  if (ch.length >= 2) {
    const best = ch[0];
    const worst = ch[ch.length - 1];
    if ((best.per100 ?? 0) >= (worst.per100 ?? 0) * 1.5 && (best.per100 ?? 0) > 0) {
      return {
        id: "potential-channel", kind: "potential", tone: "info", title: `${best.name} wirkt am stärksten`,
        text: `${best.name} bringt ${n1(best.per100 ?? 0)} Termine je 100 Versuche, ${worst.name} ${n1(worst.per100 ?? 0)}. Mehr Zeit für ${best.name} bringt rechnerisch mehr Termine.`,
        evidence: "vermutung", basis: `Letzte 90 Tage: ${best.name} ${num(best.appointments)} Termine aus ${num(best.activity)} Versuchen, ${worst.name} ${num(worst.appointments)} aus ${num(worst.activity)}.`,
        href: "/cockpit/auswertung", weight: 0,
        figure: { value: n1(best.per100 ?? 0), label: `Termine je 100 Versuche über ${best.name}` },
      };
    }
  }
  return null;
}

/** Engpass im Gesamtbestand der Namensliste, sofern er nicht schon das Potenzial ist. */
function bottleneckOf(contacts: readonly Contact[], leak: StepKey | null): SmartInsight | null {
  const { steps, bottleneck } = stageConversion(contacts);
  if (bottleneck == null) return null;
  const st = steps[bottleneck];
  const prev = steps[bottleneck - 1];
  const same: Partial<Record<StepKey, string>> = { responses: "Gespräche", appointments: "Termine", clients: "Abschlüsse" };
  if (leak && same[leak] === st.label) return null;
  return {
    id: `bottleneck-${bottleneck}`, kind: "bottleneck", tone: "warn", title: `Engpass: ${prev.label} → ${st.label}`,
    text: `Nur ${pct(st.fromPrev)} kommen weiter (${num(st.value)} von ${num(prev.value)}). Hier verlierst du anteilig die meisten Kontakte.`,
    evidence: "beleg", basis: "Gesamtbestand der Namensliste: höchste je erreichte Stufe je Kontakt.",
    href: "/cockpit/auswertung", weight: 1 - (st.fromPrev ?? 0),
  };
}

/** Abweichung von den Monatszielen beim jetzigen Tempo. */
function goalOf(L: Ledger, goals: Goals, today: DateStr): SmartInsight | null {
  const f = forecastMonth(L, goals, today);
  if (!f.length) return null;
  const behind = f.filter((x) => !x.onTrack).sort((a, b) => a.projected / a.goal - b.projected / b.goal);
  const elapsed = parseDate(today).getDate();
  if (!behind.length) {
    return {
      id: "goal-ok", kind: "goal", tone: "good", title: "Monatsziele auf Kurs",
      text: `${num(f.length)} von ${num(f.length)} Zielen erreichst du beim jetzigen Tempo.`,
      evidence: "vermutung", basis: f.map((x) => `${x.label}: ${x.def}`).join(" "), href: "/cockpit/ziele", weight: 0,
    };
  }
  const w = behind[0];
  const fmt = w.key === "revenue" ? eur : num;
  return {
    id: `goal-${w.key}`, kind: "goal", tone: "bad",
    title: behind.length > 1 ? `${num(behind.length)} Ziele hinter Plan` : `${w.label} hinter Plan`,
    text: `${w.label}: Hochrechnung ${fmt(Math.round(w.projected))} von ${fmt(w.goal)}. Nötig sind ${fmtPerDay(w.key, w.perDayNeeded, true)} pro Tag, bisher ${fmtPerDay(w.key, w.actual / elapsed)}.`,
    evidence: "vermutung", basis: w.def, href: "/cockpit/ziele", weight: 1 - w.projected / w.goal,
  };
}

/** Stärken und Schwächen: Kanäle (90 Tage) und Bereiche der Tagesziele (28 Tage). */
function strengthsOf(L: Ledger, today: DateStr): SmartInsight[] {
  const out: SmartInsight[] = [];
  const ch = channelSuccess(L, today).filter((x) => x.per100 != null);
  if (ch.length >= 2 && (ch[0].per100 ?? 0) >= (ch[ch.length - 1].per100 ?? 0) * 1.5 && (ch[0].per100 ?? 0) > 0) {
    const b = ch[0];
    const w = ch[ch.length - 1];
    out.push({
      id: `strength-channel-${b.id}`, kind: "strength", tone: "good", title: `Stärkster Kanal: ${b.name}`,
      text: `${n1(b.per100 ?? 0)} Termine je 100 Versuche, ${w.name} nur ${n1(w.per100 ?? 0)}.`,
      evidence: "beleg", basis: `Letzte 90 Tage, Kanäle ab 10 Versuchen: ${b.name} ${num(b.appointments)} aus ${num(b.activity)}, ${w.name} ${num(w.appointments)} aus ${num(w.activity)}.`,
      href: "/cockpit/auswertung", weight: b.per100 ?? 0,
    });
  }
  const days = countedDays(L, today);
  if (days.length >= 5) {
    const cats = CATEGORY_ORDER.map((k) => ({ k, v: perfOver(L, days, today, (t) => t.category === k) }))
      .filter((x): x is { k: typeof x.k; v: NonNullable<typeof x.v> } => x.v != null && x.v.days >= 5);
    const strong = [...cats].sort((a, b) => b.v.pct - a.v.pct)[0];
    const weak = [...cats].sort((a, b) => a.v.pct - b.v.pct)[0];
    if (strong && strong.v.pct >= 0.8 && !out.length) {
      out.push({
        id: `strength-${strong.k}`, kind: "strength", tone: "good", title: `Stärke: ${CATEGORIES[strong.k].name}`,
        text: `${pct(strong.v.pct)} Erfüllung der Tagesziele an ${num(strong.v.days)} Tagen.`,
        evidence: "beleg", basis: `Letzte ${SCORE_WINDOW} Tage ohne Ruhetage: Erfüllungsgrad der Aufgaben dieses Bereichs.`, href: "/cockpit/auswertung", weight: strong.v.pct,
      });
    }
    if (weak && weak.v.pct < 0.5) {
      out.push({
        id: `weakness-${weak.k}`, kind: "weakness", tone: "warn", title: `Schwäche: ${CATEGORIES[weak.k].name}`,
        text: `Nur ${pct(weak.v.pct)} Erfüllung der Tagesziele an ${num(weak.v.days)} Tagen.`,
        evidence: "beleg", basis: `Letzte ${SCORE_WINDOW} Tage ohne Ruhetage: Erfüllungsgrad der Aufgaben dieses Bereichs.`, href: "/cockpit/tag", weight: 1 - weak.v.pct,
      });
    }
  }
  return out;
}

/** Positive Entwicklungen: die letzten 14 Tage gegen die 14 davor, ab 20 % Zuwachs auf belastbarer Grundlage. */
export function positiveTrends(L: Ledger, today: DateStr): { id: string; text: string; rise: number }[] {
  const recent = range(addDays(today, -13), today);
  const before = range(addDays(today, -27), addDays(today, -14));
  if (before[before.length - 1] < countsFrom(L.days, today)) return [];
  const out: { id: string; text: string; rise: number }[] = [];
  const a1 = sumActivity(L.days, recent);
  const a0 = sumActivity(L.days, before);
  for (const ch of CHANNELS) {
    if (a0[ch.id] >= 10 && a1[ch.id] >= a0[ch.id] * 1.2) {
      out.push({ id: `act-${ch.id}`, rise: a1[ch.id] / a0[ch.id] - 1, text: `${ch.name}: ${num(a1[ch.id])} Kontaktversuche in den letzten 14 Tagen, davor ${num(a0[ch.id])}.` });
    }
  }
  const o1 = sumOutcome(L.days, recent).appointments;
  const o0 = sumOutcome(L.days, before).appointments;
  if (o0 >= 3 && o1 >= o0 * 1.2) out.push({ id: "appts", rise: o1 / o0 - 1, text: `Termine: ${num(o1)} in den letzten 14 Tagen, davor ${num(o0)}.` });
  return out.sort((x, y) => y.rise - x.rise);
}

function trendsOf(L: Ledger, today: DateStr): SmartInsight[] {
  const out: SmartInsight[] = [];
  const down = negativeTrends(L, today)[0];
  if (down) {
    out.push({
      id: `trend-down-${down.id}`, kind: "trend", tone: "bad", title: `Rückgang um ${pct(down.drop)}`, text: down.text,
      evidence: "beleg", basis: "Letzte 14 Tage gegen die 14 Tage davor. Gemeldet ab 20 % Rückgang auf belastbarer Grundlage.",
      href: "/cockpit/auswertung", weight: down.drop,
    });
  }
  const up = positiveTrends(L, today)[0];
  if (up) {
    out.push({
      id: `trend-up-${up.id}`, kind: "trend", tone: "good", title: `Zuwachs um ${pct(up.rise)}`, text: up.text,
      evidence: "beleg", basis: "Letzte 14 Tage gegen die 14 Tage davor. Gemeldet ab 20 % Zuwachs auf belastbarer Grundlage.",
      href: "/cockpit/auswertung", weight: up.rise,
    });
  }
  return out;
}

/** Die drei nächsten Schritte: Prioritäten des Briefings, ergänzt um das nötige Tempo fürs Monatsziel. */
function actionsOf(L: Ledger, contacts: readonly Contact[], goals: Goals, today: DateStr, allow: Allow): SmartInsight[] {
  const b = briefing(L, contacts, goals, today);
  const dt = parseDate(today);
  const need = monthNeed(L, contacts, goals[monthKey(dt.getFullYear(), dt.getMonth())], today);
  const cand: SmartInsight[] = [];
  const pace = need.pacePerDay;
  const perDay = need.attemptsPerDay;
  const tempo = perDay != null && perDay > 0 && pace != null && perDay > pace * 1.05 && allow({ id: "action-tempo", kind: "action" });
  if (tempo) {
    cand.push({
      id: "action-tempo", kind: "action", tone: "info", title: `${num(Math.ceil(perDay))} Kontaktversuche pro Arbeitstag`,
      text: `So reicht es mit deinen Quoten fürs Monatsziel. Bisher ${n1(pace)} pro Tag.`,
      evidence: "vermutung", basis: need.steps.join(" · "), href: "/cockpit/tag", weight: 75,
    });
  }
  for (const p of b.priorities) {
    // Das konkrete Tempo ersetzt den allgemeinen Hinweis „Tempo erhöhen“.
    if (tempo && p.id.startsWith("goal-")) continue;
    cand.push({ id: `action-${p.id}`, kind: "action", tone: "info", title: p.title, text: p.why, evidence: "beleg", basis: p.why, href: p.href, weight: p.score });
  }
  return cand.filter(allow).sort((a, b2) => b2.weight - a.weight).slice(0, 3);
}

/**
 * Welche Erkenntnisse gezeigt werden dürfen, z. B. nach Tarif. Die Rechnung
 * kennt keine Tarife; die Zuordnung steht in lib/plans/insights.ts.
 */
export type Allow = (i: Pick<SmartInsight, "id" | "kind">) => boolean;
const ALL: Allow = () => true;

/**
 * Alle Erkenntnisse für einen Zeitraum (dates, meist die gewählte Woche).
 * Ziele, Trends und Stärken beziehen sich auf Monat, 14 bzw. 28 und 90 Tage;
 * jede Erkenntnis nennt ihre Grundlage.
 */
export function smart(L: Ledger, contacts: readonly Contact[], goals: Goals, today: DateStr, dates: readonly DateStr[], allow: Allow = ALL): Smart {
  const c = chain(L, contacts, dates, today);
  const ok = (x: SmartInsight | null) => (x && allow(x) ? x : null);
  const potential = ok(potentialOf(c, contacts, L, today));
  const goal = goalOf(L, goals, today);
  const bottleneck = bottleneckOf(contacts, c.leak);
  const sw = strengthsOf(L, today);
  const trends = trendsOf(L, today);
  const insights = [potential, goal, bottleneck, ...sw.filter((x) => x.kind === "weakness"), ...trends.filter((x) => x.tone === "bad"), ...sw.filter((x) => x.kind === "strength"), ...trends.filter((x) => x.tone === "good")]
    .filter((x): x is SmartInsight => x != null && allow(x));
  return { potential, insights, actions: actionsOf(L, contacts, goals, today, allow), chain: c };
}

/** Name der Stufe für Texte außerhalb dieser Datei. */
export const stepLabel = (k: StepKey) => STEP_LABELS[k];
