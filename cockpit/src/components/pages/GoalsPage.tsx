"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { addDays, fmtLong, isoWeek, monthKey, MONTHS, pad, parseDate, weekdayShort, weekKey, type DateStr } from "@/lib/domain/dates";
import { eur, num, pct } from "@/lib/domain/format";
import { forecastMonth } from "@/lib/domain/intelligence";
import { countsFrom, perfOver, sumActivity, sumOutcome, type Ledger } from "@/lib/domain/performance";
import { monthDates, reflectionInfo, spanDates } from "@/lib/domain/periods";
import { EMPTY_GOAL, type Goal } from "@/lib/domain/quotas";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import type { StoreSnapshot } from "@/lib/store/local";
import { selectDay } from "@/lib/store/selected-day";
import { closingName, type ClosingSetup } from "@/lib/domain/closing";
import { Card, Empty, NoteField, NumberField, ProgressRow } from "../ui";
import { scrollToSection } from "@/lib/url";
import { ForecastDemo, ForecastRows } from "../goals/Forecast";
import { GoalSimulator, SimulatorDemo } from "../goals/GoalSimulator";
import { Locked } from "../plan/Gate";
import { Skeleton } from "../Skeleton";
import { ExpertHint } from "../ExpertHint";
import { HiddenSections, HideButton, Section, SectionsProvider } from "../Sections";
import { prefs, setSectionHidden } from "@/lib/store/prefs";

type GoalField = { key: keyof Goal; label: string; step: number };
/** Zielfelder; die beiden Abschlussfelder tragen deine eigenen Begriffe aus der Tagesplanung. */
const goalFields = (c?: ClosingSetup): GoalField[] => [
  { key: "appointments", label: "Termine", step: 1 },
  { key: "clients", label: closingName(c, "clients"), step: 1 },
  { key: "partners", label: closingName(c, "partners"), step: 1 },
  { key: "revenue", label: "Umsatz (€)", step: 100 },
];

/** So viele frühere Rückblicke stehen zunächst da. */
const PAST_LIMIT = 8;
/** Tagesnotizen der letzten so vielen Tage. */
const NOTE_DAYS = 30;

const perfPill = (p: number | null | undefined) => (p == null ? "pill n" : p >= 0.8 ? "pill g" : p >= 0.5 ? "pill w" : "pill c");

export default function GoalsPage() {
  const s = useStore();
  const today = useToday();
  const router = useRouter();
  if (!s || !today) return <Skeleton />;
  const openDay = (d: DateStr) => {
    selectDay(d === today ? null : d);
    router.push("/cockpit/tag");
  };
  return <GoalsView s={s} today={today} openDay={openDay} />;
}

function GoalsView({ s, today, openDay }: { s: StoreSnapshot; today: DateStr; openDay: (d: DateStr) => void }) {
  const L = ledgerOf(s);
  const { goals, reflections } = s.state.data;
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const mk = monthKey(y, m);
  const yk = String(y);
  const wk = spanDates("week", today);
  const mDates = monthDates(y, m);
  const yDates = spanDates("year", today);
  const wKey = weekKey(today);
  const mKey = `M${mk}`;
  const forecast = forecastMonth(L, goals, today);

  // Kommt jemand über /cockpit/ziele#zielrechner (etwa aus dem Schnellzugriff), steht der Rechner oben.
  // Wer ihn so ausdrücklich öffnet, bekommt ihn auch, wenn er ausgeblendet war.
  useEffect(() => {
    if (window.location.hash !== "#zielrechner") return;
    if (!prefs.get().hiddenSections.includes("ziele.zielrechner")) {
      scrollToSection("zielrechner");
      return;
    }
    setSectionHidden("ziele.zielrechner", false);
    requestAnimationFrame(() => scrollToSection("zielrechner"));
  }, []);

  return (
    <SectionsProvider>
      <Card title="Zielvorgaben" sub={`Monat ${MONTHS[m]} ${y} und Jahr ${y}`}>
        <div className="cb">
          <GoalEditor month={goals[mk]} year={goals[yk]} closing={L.closing}>
            <div className="ggrid">
              <GoalBox title="Monatsziel" goalKey={mk} goal={goals[mk]} closing={L.closing} />
              <GoalBox title="Jahresziel" goalKey={yk} goal={goals[yk]} closing={L.closing} />
            </div>
          </GoalEditor>
        </div>
      </Card>

      <Section id="ziele.fortschritt">
        <Card title="Fortschritt" sub="Was du erreicht hast, gegen deine Ziele" className="mt" extra={<HideButton id="ziele.fortschritt" />}>
          <div className="cb">
            <div className="grid g3 gprog">
              <ProgressBox title="Diese Woche" L={L} dates={wk} today={today} className="x-detail" />
              <ProgressBox title={`${MONTHS[m]} ${y}`} L={L} dates={mDates} today={today} goal={goals[mk]} />
              <ProgressBox title={`Jahr ${y}`} L={L} dates={yDates} today={today} goal={goals[yk]} />
            </div>
            <p className="mini muted x-detail" style={{ margin: "4px 0 0" }}>Für die Woche gibt es kein eigenes Ziel; sie zeigt, was bisher zusammenkam.</p>
          </div>
        </Card>
      </Section>

      <Section id="ziele.prognose">
        <Card title="Prognose" sub={`${MONTHS[m]} ${y} beim jetzigen Tempo`} className="mt" extra={<HideButton id="ziele.prognose" />}>
          <Locked feature="forecasting" title="Prognose" preview={<ForecastDemo />}>
            {forecast.length ? (
              <ForecastRows f={forecast} detailed />
            ) : (
              <Empty title="Noch keine Monatsziele">Trag oben ein, was du diesen Monat erreichen willst. Dann steht hier, ob du auf Kurs bist und wann du dein Ziel voraussichtlich erreichst.</Empty>
            )}
          </Locked>
        </Card>
      </Section>

      <Section id="ziele.zielrechner">
        <Card
          id="zielrechner" title="Zielrechner" sub="Dein Umsatzziel rückwärts gerechnet: Was muss pro Arbeitstag passieren?" className="mt"
          extra={<HideButton id="ziele.zielrechner" />}
        >
          <Locked feature="goal.simulator" title="Zielrechner" preview={<SimulatorDemo />}>
            <GoalSimulator s={s} today={today} />
          </Locked>
        </Card>
      </Section>

      <Section id="ziele.reflexion">
        <Card title="Reflexion" sub="Wochen- und Monatsrückblick" className="mt" extra={<HideButton id="ziele.reflexion" />}>
          <div className="cb">
            <div className="grid g2">
              <ReflectionBox
                key={wKey} rkey={wKey} title={`Woche KW ${pad(isoWeek(now).w)}`} perf={perfOver(L, wk, today)?.pct}
                text={reflections[wKey] ?? ""} placeholder="Was hat diese Woche funktioniert? Was änderst du nächste Woche konkret?"
              />
              <ReflectionBox
                key={mKey} rkey={mKey} title={`${MONTHS[m]} ${y}`} perf={perfOver(L, mDates, today)?.pct}
                text={reflections[mKey] ?? ""} placeholder="Was war der wichtigste Fortschritt in diesem Monat? Woran arbeitest du im nächsten?"
              />
            </div>
          </div>
        </Card>
      </Section>

      <Section id="ziele.notizen"><DayNotes L={L} today={today} openDay={openDay} /></Section>
      <Section id="ziele.rueckblicke"><PastReflections reflections={reflections} skip={[wKey, mKey]} /></Section>
      <Section id="ziele.monate"><MonthTable L={L} today={today} year={y} month={m} yDates={yDates} /></Section>
      <HiddenSections page="ziele" />
      <ExpertHint what="die Rechenwege von Prognose und Zielrechner, die Herkunft jeder Annahme und die Monatstabelle" />
    </SectionsProvider>
  );
}

const hasGoal = (g: Goal | undefined) => !!g && goalFields().some((f) => g[f.key] > 0);

/**
 * Gesetzte Ziele in einer Zeile, z. B. „Termine 40 · Mandanten 8 · Umsatz 20.000 €“.
 * Name vor der Zahl: Bei eigenen Begriffen ist die Einzahl unbekannt („1 Kunden“).
 */
function goalLine(g: Goal | undefined, c?: ClosingSetup): string {
  if (!g || !hasGoal(g)) return "kein Ziel";
  return goalFields(c).filter((f) => g[f.key] > 0)
    .map((f) => (f.key === "revenue" ? `Umsatz ${eur(g.revenue)}` : `${f.label} ${num(g[f.key])}`))
    .join(" · ");
}

/**
 * Zielvorgaben zum Aufklappen: Sind Ziele gesetzt, steht oben eine Zeile mit
 * ihnen und die Felder sind eingeklappt. Ohne Monatsziel sind sie offen.
 */
function GoalEditor({ month, year, closing, children }: { month: Goal | undefined; year: Goal | undefined; closing?: ClosingSetup; children: ReactNode }) {
  const [open, setOpen] = useState(() => !hasGoal(month));
  return (
    <details className="gedit" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span><b>Monat</b>{goalLine(month, closing)}</span>
        <span><b>Jahr</b>{goalLine(year, closing)}</span>
        <span className="gedit-act">{open ? "Einklappen" : "Ziele bearbeiten"}</span>
      </summary>
      {children}
    </details>
  );
}

function GoalBox({ title, goalKey, goal, closing }: { title: string; goalKey: string; goal: Goal | undefined; closing?: ClosingSetup }) {
  const g = goal ?? EMPTY_GOAL;
  return (
    <fieldset className="gbox">
      <legend className="fl">{title}</legend>
      {goalFields(closing).map((f) => (
        <NumberField
          key={f.key} label={f.label} ariaLabel={`${title} ${f.label}`} value={g[f.key]} step={f.step}
          onCommit={(v) => store.setGoal(goalKey, f.key, v)}
        />
      ))}
    </fieldset>
  );
}

function ProgressBox(props: { title: string; L: Ledger; dates: DateStr[]; today: DateStr; goal?: Goal; className?: string }) {
  const o = sumOutcome(props.L.days, props.dates);
  const p = perfOver(props.L, props.dates, props.today);
  const g = props.goal ?? EMPTY_GOAL;
  return (
    <div className={props.className}>
      <div className="fl" style={{ marginBottom: 6 }}>{props.title}</div>
      <ProgressRow label="Tagesziele erreicht" value={p ? Math.round(p.pct * 100) : null} goal={100} format={(v) => `${v} %`} />
      <ProgressRow label="Termine" value={o.appointments} goal={g.appointments} />
      <ProgressRow label={closingName(props.L.closing, "clients")} value={o.clients} goal={g.clients} />
      <ProgressRow label={closingName(props.L.closing, "partners")} value={o.partners} goal={g.partners} />
      <ProgressRow label="Umsatz" value={o.revenue} goal={g.revenue} format={eur} className="gold" />
    </div>
  );
}

function ReflectionBox(props: { rkey: string; title: string; perf: number | undefined; text: string; placeholder: string }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
        <span className="fl">{props.title}</span>
        <span className={perfPill(props.perf)} style={{ marginLeft: "auto" }} title="Tagesziele erreicht">
          {pct(props.perf)}
        </span>
      </div>
      <NoteField
        label={`Reflexion ${props.title}`} initial={props.text} placeholder={props.placeholder}
        onSave={(v) => store.setReflection(props.rkey, v)}
      />
    </div>
  );
}

/** Notizen aus der Tagesplanung, damit der Rückblick nicht aus dem Gedächtnis kommen muss. */
function DayNotes({ L, today, openDay }: { L: Ledger; today: DateStr; openDay: (d: DateStr) => void }) {
  const from = addDays(today, -(NOTE_DAYS - 1));
  const notes = Object.entries(L.days)
    .filter(([d, r]) => d >= from && d <= today && r.note?.trim())
    .sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <Card title="Tagesnotizen" sub={`Letzte ${NOTE_DAYS} Tage, neueste zuerst`} className="mt" extra={<HideButton id="ziele.notizen" />}>
      {!notes.length ? (
        <Empty title="Keine Notizen in den letzten 30 Tagen">Notizen schreibst du in der Tagesplanung, unter jedem Tag.</Empty>
      ) : (
        <ul className="notes">
          {notes.map(([d, r]) => (
            <li key={d}>
              <div className="notes-h">
                <b>{weekdayShort(d)}, {fmtLong(d)}</b>
                <button type="button" className="linkbtn" onClick={() => openDay(d)} aria-label={`${fmtLong(d)} in der Tagesplanung öffnen`}>
                  Tag öffnen
                </button>
              </div>
              <p>{r.note}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PastReflections({ reflections, skip }: { reflections: Record<string, string>; skip: string[] }) {
  const [all, setAll] = useState(false);
  const past = Object.keys(reflections)
    .filter((k) => !skip.includes(k) && reflections[k]?.trim())
    .map((k) => ({ key: k, info: reflectionInfo(k) }))
    .filter((x): x is { key: string; info: NonNullable<ReturnType<typeof reflectionInfo>> } => x.info != null)
    .sort((a, b) => (a.info.end < b.info.end ? 1 : a.info.end > b.info.end ? -1 : a.key.startsWith("M") ? -1 : 1));
  if (!past.length) return null;
  const shown = all ? past : past.slice(0, PAST_LIMIT);
  return (
    <Card title="Frühere Rückblicke" sub={`${num(past.length)} gespeichert`} className="mt" extra={<HideButton id="ziele.rueckblicke" />}>
      <div className="cb">
        {shown.map((x) => (
          <details key={x.key} className="past">
            <summary>{x.info.label}</summary>
            <NoteField label={`Reflexion ${x.info.label}`} initial={reflections[x.key]} onSave={(v) => store.setReflection(x.key, v)} />
          </details>
        ))}
        {past.length > PAST_LIMIT && !all && (
          <button type="button" className="btn sec sm" style={{ marginTop: 10 }} onClick={() => setAll(true)}>
            Alle {num(past.length)} zeigen
          </button>
        )}
      </div>
    </Card>
  );
}

function MonthTable(props: { L: Ledger; today: DateStr; year: number; month: number; yDates: DateStr[] }) {
  const { L, today, year } = props;
  const from = countsFrom(L.days, today);
  const rows = MONTHS.map((name, i) => {
    const dates = monthDates(year, i);
    // Ohne Datengrundlage: Monate in der Zukunft und vor deinem ersten Eintrag.
    const empty = dates[0] > today || dates[dates.length - 1] < from;
    return { name, i, empty, perf: perfOver(L, dates, today), act: sumActivity(L.days, dates), out: sumOutcome(L.days, dates) };
  });
  const tot = rows.reduce(
    (t, r) => ({
      act: t.act + r.act.total, appointments: t.appointments + r.out.appointments, clients: t.clients + r.out.clients,
      partners: t.partners + r.out.partners, revenue: t.revenue + r.out.revenue,
    }),
    { act: 0, appointments: 0, clients: 0, partners: 0, revenue: 0 },
  );
  const yp = perfOver(L, props.yDates, today);
  const color = (p: number) => (p >= 0.8 ? "var(--good)" : p >= 0.5 ? "var(--ink)" : "var(--crit)");
  return (
    <Card
      title={`Monate ${year}`} sub="Monate vor deinem ersten Eintrag und in der Zukunft stehen leer" className="mt x-detail"
      extra={<HideButton id="ziele.monate" />}
    >
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Monat</th>
              <th className="num">Tagesziele</th>
              <th className="num">Kontaktversuche</th>
              <th className="num">Termine</th>
              <th className="num">{closingName(L.closing, "clients")}</th>
              <th className="num">{closingName(L.closing, "partners")}</th>
              <th className="num">Umsatz</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className={r.i === props.month ? "now" : undefined} aria-current={r.i === props.month ? "date" : undefined}>
                <td>{r.name}</td>
                <td className="num" style={{ fontWeight: 700, color: r.perf ? color(r.perf.pct) : undefined }}>{pct(r.perf?.pct)}</td>
                <td className="num">{r.empty ? "–" : num(r.act.total)}</td>
                <td className="num">{r.empty ? "–" : num(r.out.appointments)}</td>
                <td className="num">{r.empty ? "–" : num(r.out.clients)}</td>
                <td className="num">{r.empty ? "–" : num(r.out.partners)}</td>
                <td className="num">{r.empty ? "–" : eur(r.out.revenue)}</td>
              </tr>
            ))}
            <tr className="sum">
              <td>Gesamt</td>
              <td className="num">{pct(yp?.pct)}</td>
              <td className="num">{num(tot.act)}</td>
              <td className="num">{num(tot.appointments)}</td>
              <td className="num">{num(tot.clients)}</td>
              <td className="num">{num(tot.partners)}</td>
              <td className="num">{eur(tot.revenue)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}
