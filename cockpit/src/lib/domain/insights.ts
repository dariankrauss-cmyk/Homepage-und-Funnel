/**
 * Handlungsempfehlungen, nur aus echten Daten abgeleitet. Übernommen aus dem
 * Prototyp. Fehlen Daten, gibt es keinen Hinweis statt eines geratenen.
 */
import type { DateStr } from "./dates";
import { pct } from "./format";
import { countOf, isRest, streak, type Ledger } from "./performance";
import { prevDates, spanDates } from "./periods";
import { quotas } from "./quotas";
import { targetOf, tasksOn } from "./tasks";

export interface Insight {
  kind: "ok" | "todo" | "warn";
  text: string;
  /** "action": etwas zu tun; "fact": eine Beobachtung */
  type: "action" | "fact";
  /** Thema, damit tiefere Erkenntnisse zum selben Thema diesen Hinweis ersetzen können */
  topic: "task" | "quota" | "channel" | "streak";
  href: string;
}

export function insights(L: Ledger, today: DateStr, day: DateStr = today): Insight[] {
  const out: Insight[] = [];
  const list = tasksOn(L.versions, day);
  if (!isRest(L.days, day)) {
    for (const t of list.filter((x) => x.kind === "count")) {
      const v = countOf(L.days, day, t.id);
      const soll = targetOf(t);
      if (v > 0 && v < soll) out.push({ kind: "todo", type: "action", topic: "task", href: "/cockpit/tag", text: `Dir fehlen noch ${soll - v} ${t.name} für dein Tagesziel.` });
    }
    const open = list.filter((t) => countOf(L.days, day, t.id) < targetOf(t));
    if (open.length && open.length <= 3) {
      out.push({ kind: "todo", type: "action", topic: "task", href: "/cockpit/tag", text: `Noch offen heute: ${open.map((t) => t.name).join(", ")}.` });
    }
  }
  const wk = spanDates("week", today);
  const qa = quotas(L.days, wk);
  const qb = quotas(L.days, prevDates(wk));
  const a = qa.terminierung.v;
  const b = qb.terminierung.v;
  if (a != null && b != null && b > 0 && Math.abs(a - b) >= 0.02) {
    out.push({
      kind: a > b ? "ok" : "warn", type: "fact", topic: "quota", href: "/cockpit/auswertung",
      text: `Deine Terminierungsquote ist gegenüber letzter Woche ${a > b ? "gestiegen" : "gesunken"} – von ${pct(b)} auf ${pct(a)}.`,
    });
  }
  const ch = qa.kanal.filter((k) => k.q != null && k.activity >= 5).sort((x, y) => (y.q ?? 0) - (x.q ?? 0));
  if (ch.length >= 2 && (ch[0].q ?? 0) > (ch[ch.length - 1].q ?? 0)) {
    const lo = ch[ch.length - 1];
    out.push({ kind: "ok", type: "fact", topic: "channel", href: "/cockpit/auswertung", text: `Deine ${ch[0].name}-Akquise terminiert aktuell am besten: ${pct(ch[0].q)} gegenüber ${pct(lo.q)} bei ${lo.name}.` });
  }
  const st = streak(L, today);
  if (st >= 3) out.push({ kind: "ok", type: "fact", topic: "streak", href: "/cockpit/tag", text: `Du hast ${st} Tage in Folge deine Ziele erreicht.` });
  return out;
}
