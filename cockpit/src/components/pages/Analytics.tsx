"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { daysBetween, fmtLong, fmtShort, parseDate, weekdayShort, type DateStr } from "@/lib/domain/dates";
import {
  outputDef, profile, revenueTrend, seriesOption, seriesOptions, seriesTotals, seriesWithPrev, targetRows,
  type ProfileAxis, type SeriesMetric, type SeriesOption,
} from "@/lib/domain/analysis";
import { activityHeat, drill, drillMetrics, fmtDrill, type DrillMetric } from "@/lib/domain/drill";
import { closingName } from "@/lib/domain/closing";
import { eur, num, num1, pct } from "@/lib/domain/format";
import { channelSuccess } from "@/lib/domain/intelligence";
import { isRest, perfOver, sumActivity, sumOutcome, tracksResponses, type Ledger } from "@/lib/domain/performance";
import { quotas, type Goals, type Quota } from "@/lib/domain/quotas";
import { chain } from "@/lib/domain/chain";
import { useAccess } from "@/lib/plans/client";
import { historyFrom } from "@/lib/plans/history";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import type { StoreSnapshot } from "@/lib/store/local";
import { selectDay } from "@/lib/store/selected-day";
import { BarChart, LineChart, MonthCalendar, TargetBars, YearHeatmap } from "../charts";
import { profileState, ProfileRadar } from "../analysis/ProfileRadar";
import { Locked, useFeature } from "../plan/Gate";
import { HiddenSections, HideButton, Section, SectionsProvider } from "../Sections";
import type { SectionKey } from "@/lib/domain/sections";
import { ChainView } from "../dashboard/Smart";
import { ExpertHint } from "../ExpertHint";
import { SpanPicker, useSpan } from "../SpanPicker";
import { Card, Empty, Kpi, Trend } from "../ui";
import { Skeleton } from "../Skeleton";

/** Zahl mit passendem Wort: 1 Termin, 2 Termine. */
const count = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

export default function Analytics() {
  const s = useStore();
  const today = useToday();
  const router = useRouter();
  if (!s || !today) return <Skeleton />;
  const openDay = (d: DateStr) => {
    selectDay(d === today ? null : d);
    router.push("/cockpit/tag");
  };
  return <AnalyticsView s={s} today={today} openDay={openDay} />;
}

/** Bereiche in den Tarif-Gruppen unten auf der Seite (siehe die beiden Locked). */
const ADVANCED_SECTIONS: SectionKey[] = ["analyse.umsatz", "analyse.drill", "analyse.kanaele"];
const PREMIUM_SECTIONS: SectionKey[] = ["analyse.kanalerfolg", "analyse.jahr"];

function AnalyticsView({ s, today, openDay }: { s: StoreSnapshot; today: DateStr; openDay: (d: DateStr) => void }) {
  const sp = useSpan(today);
  const { dates, cmp, vs } = sp;
  const goals = s.state.data.goals;
  const L = ledgerOf(s);
  const q = quotas(L.days, dates);
  const clientsName = closingName(L.closing, "clients");
  const partnersName = closingName(L.closing, "partners");
  const extras = L.closing?.extra ?? [];
  const responses = tracksResponses(L.days);
  const actCur = sumActivity(L.days, cmp.cur);
  const actPrev = sumActivity(L.days, cmp.prev);
  const outCur = sumOutcome(L.days, cmp.cur);
  const outPrev = sumOutcome(L.days, cmp.prev);
  const perf = perfOver(L, dates, today);
  const deep = useFeature("insights.advanced") === true;
  const advanced = useFeature("analytics.advanced") === true;
  const premium = useFeature("analytics.premium") === true;
  const kpi = (n: number, cur: number, prev: number, f: (v: number) => string = num) => ({
    value: f(n), sub: vs.short, trend: <Trend cur={cur} prev={prev} />,
  });

  return (
    // Mit Premium steht der Kanalvergleich nur in der Expertenansicht (Kanal-Erfolg zeigt es genauer).
    <SectionsProvider
      expertOnly={premium ? ["analyse.kanaele"] : []}
      locked={[...(advanced ? [] : ADVANCED_SECTIONS), ...(premium ? [] : PREMIUM_SECTIONS)]}
    >
      <SpanPicker today={today} />
      <Section id="analyse.kette">
        <Card title="Leistungskette" sub={`${sp.label} · Trends ${vs.short}`} className="mb" extra={<HideButton id="analyse.kette" />}>
          <div className="cb">
            <ChainView
              c={chain(L, dates, today)} deep={deep}
              trends={{
                attempts: [actCur.total, actPrev.total],
                responses: [outCur.responses, outPrev.responses],
                appointments: [outCur.appointments, outPrev.appointments],
                clients: [outCur.clients, outPrev.clients],
                revenue: [outCur.revenue, outPrev.revenue],
              }}
            />
            {/* Was die Kette nicht als Stufe zeigt, steht darunter: kein Abschluss geht verloren. */}
            <p className="chain-more">
              Abschlüsse in der Kette: <b>{clientsName}</b>. Außerdem im Zeitraum:{" "}
              {[[partnersName, q.outcome.partners] as const, ...extras.map((f) => [f.name, q.outcome.extra[f.id] ?? 0] as const)].map(([n, v], i) => (
                <Fragment key={n}>{i > 0 && " · "}{n} <b>{num(v)}</b></Fragment>
              ))}
            </p>
          </div>
        </Card>
      </Section>
      <p className="tiny muted x-detail" style={{ margin: "0 0 12px" }}>
        Aktivität ist nicht Ergebnis. Die obere Reihe zählt, was du getan hast, die Quoten darunter, was dabei
        herauskam. Jede Quote nennt Zähler und Nenner und unter „So wird gerechnet“ ihre Rechnung.
      </p>

      <div className="kpis x-detail">
        <Kpi area="inp" label="Kontaktversuche" {...kpi(q.activity.total, actCur.total, actPrev.total)} />
        {responses && <Kpi area="inp" label="Rückmeldungen" {...kpi(q.outcome.responses, outCur.responses, outPrev.responses)} />}
        <Kpi area="out" label="Termine" {...kpi(q.outcome.appointments, outCur.appointments, outPrev.appointments)} />
        <Kpi area="out" label={clientsName} {...kpi(q.outcome.clients, outCur.clients, outPrev.clients)} />
        <Kpi area="out" label={partnersName} {...kpi(q.outcome.partners, outCur.partners, outPrev.partners)} />
        {extras.map((f) => (
          <Kpi key={f.id} area="out" label={f.name} {...kpi(q.outcome.extra[f.id] ?? 0, outCur.extra[f.id] ?? 0, outPrev.extra[f.id] ?? 0)} />
        ))}
        <Kpi area="out" label="Umsatz" {...kpi(q.outcome.revenue, outCur.revenue, outPrev.revenue, eur)} />
      </div>

      <div className="qgrid mt">
        <QuotaCard
          hide="analyse.termin" title="Terminierungsquote" quota={q.terminierung} bar
          basis={(a, b) => `${count(a, "Termin", "Termine")} aus ${count(b, "Kontaktversuch", "Kontaktversuchen")}`}
        />
        <QuotaCard
          hide="analyse.rueckmeldung" title="Rückmeldequote" quota={q.rueckmeldung} bar
          empty="noch keine Rückmeldungen gezählt"
          basis={(a, b) => `${count(a, "Rückmeldung", "Rückmeldungen")} aus ${count(b, "Kontaktversuch", "Kontaktversuchen")}`}
        />
        <QuotaCard
          hide="analyse.abschluss" title="Abschlussquote" quota={q.abschluss} bar
          basis={(a, b) => `${clientsName}: ${num(a)} aus ${count(b, "Termin", "Terminen")}`}
        />
        <QuotaCard
          hide="analyse.ziel" title="Zielerreichungsquote" bar
          quota={{
            v: perf?.pct ?? null, a: perf?.days ?? 0, b: null,
            def: "Durchschnittlicher gewichteter Erfüllungsgrad deiner Tagesziele über alle vergangenen Arbeitstage im Zeitraum. Ruhetage und Tage vor deinem ersten Eintrag zählen nicht mit.",
          }}
          basis={(a) => `über ${count(a, "Arbeitstag", "Arbeitstage")}`}
        />
      </div>

      <Section id="analyse.verlauf"><TrendCard L={L} sp={sp} today={today} /></Section>

      <div className="ana-pair mt">
        <Section id="analyse.sollist"><TargetCard L={L} dates={dates} today={today} /></Section>
        <Section id="analyse.profil"><ProfileCard axes={profile(L, cmp.cur, cmp.prev, today, goals)} vs={vs} def={outputDef(L.closing)} /></Section>
      </div>

      {/* PLUS: ein gemeinsamer, ruhiger Hinweis statt einzelner gesperrter Karten. */}
      <div className="mt ana-group">
        <Locked feature="analytics.advanced" title="Erweiterte Analyse" preview={<DrillDemo />}>
          <Section id="analyse.umsatz"><RevenueCard L={L} goals={goals} today={today} from={sp.from} /></Section>

          <Section id="analyse.drill">
            <Card title="Drill-down" sub="Vom Zeitraum bis zum einzelnen Tag" className="drill-card mt x-detail" extra={<HideButton id="analyse.drill" />}>
              <DrillDown L={L} dates={dates} today={today} openDay={openDay} />
            </Card>
          </Section>

          {/* Mit Premium zeigt der Kanal-Erfolg dasselbe genauer; der Kanalvergleich steht dann nur in der Expertenansicht. */}
          <Section id="analyse.kanaele">
            <Card
              title="Akquise-Kanäle im Vergleich" sub="Termine je Kontaktversuch, nur Kanäle mit Aktivität im Zeitraum"
              className={`mt${premium ? " x-detail" : ""}`} extra={<HideButton id="analyse.kanaele" />}
            >
              <ChannelTable channels={q.kanal} />
            </Card>
          </Section>

        </Locked>
      </div>

      <div className="mt ana-group">
        <Locked feature="analytics.premium" title="Premium-Analyse" preview={<ConversionDemo />}>
          <PremiumAnalytics L={L} today={today} openDay={openDay} />
        </Locked>
      </div>
      <HiddenSections page="analyse" />
      <ExpertHint what="alle Kennzahlen einzeln, Rechenwege, Drill-down und die Jahresaktivität" />
    </SectionsProvider>
  );
}

/** Eine Veränderung in Prozent gibt es nur gegen einen Vergleichswert über 0; sonst steht sie gar nicht da. */
const comparable = (cur: number | null, prev: number | null) => cur != null && prev != null && prev !== 0;

/** Zählwörter für Hinweise: 1 Termin, 2 Termine. */
const COUNT_WORDS: Partial<Record<SeriesMetric, [string, string]>> = {
  activity: ["Kontaktversuch", "Kontaktversuche"],
  responses: ["Rückmeldung", "Rückmeldungen"],
  appointments: ["Termin", "Termine"],
};
/** Abschlussfelder tragen eigene Namen ohne bekannte Einzahl: dort steht die Zahl allein, der Name daneben. */
const fmtMetric = (m: SeriesOption, v: number): string => {
  if (m.id === "performance") return pct(v);
  if (m.id === "revenue") return eur(v);
  const words = COUNT_WORDS[m.id];
  return words ? count(Math.round(v), ...words) : num(Math.round(v));
};

/** Kennzahl je Tag, wählbar, mit dem Vorzeitraum gestrichelt daneben. */
function TrendCard({ L, sp, today }: { L: Ledger; sp: ReturnType<typeof useSpan>; today: DateStr }) {
  const [picked, setMetric] = useState<SeriesMetric>("appointments");
  const [showPrev, setShowPrev] = useState(true);
  const options = seriesOptions(L);
  // Ein entferntes eigenes Feld fällt auf Termine zurück.
  const m = seriesOption(L, picked);
  const metric = m.id;
  const pts = seriesWithPrev(L, sp.all, sp.prevAll, metric, today, sp.from);
  const totals = seriesTotals(L, sp.cmp.cur, sp.cmp.prev, metric, today);
  const prevName = sp.vs.prev;
  const f = (v: number) => fmtMetric(m, v);
  const tip = (i: number) => {
    const p = pts[i];
    const cur = `${weekdayShort(p.date)} ${fmtShort(p.date)}: ${p.v == null ? "keine Daten" : f(p.v)}`;
    return showPrev && p.prevDate ? `${cur} · ${prevName} (${fmtShort(p.prevDate)}): ${p.prev == null ? "keine Daten" : f(p.prev)}` : cur;
  };
  return (
    <Card title="Verlauf" sub={`${m.label} je Tag · ${sp.label}`} className="mt" id="verlauf" extra={<HideButton id="analyse.verlauf" />}>
      <div className="cb">
        <div className="ana-top">
          <div className="seg" role="group" aria-label="Kennzahl im Verlauf">
            {options.map((o) => (
              <button key={o.id} type="button" aria-pressed={metric === o.id} onClick={() => setMetric(o.id)}>{o.label}</button>
            ))}
          </div>
          <label className="ck">
            <input type="checkbox" checked={showPrev} onChange={(e) => setShowPrev(e.target.checked)} />
            {prevName} gestrichelt
          </label>
        </div>
        <p className="ana-line" role="status">
          <b>{totals.cur == null ? "–" : f(totals.cur)}</b>
          {m.closing && ` ${m.label}`}
          {totals.kind === "avg" ? " im Durchschnitt bis heute " : " bis heute "}
          {comparable(totals.cur, totals.prev) && <Trend cur={totals.cur} prev={totals.prev} />}
          <span className="ana-vs">{prevName} bis zum gleichen Tag: {totals.prev == null ? "–" : f(totals.prev)}</span>
        </p>
        <LineChart
          label={`${m.label} im Verlauf`} area
          color={metric === "revenue" ? "var(--s1)" : "var(--s2)"}
          max={metric === "performance" ? 1 : undefined}
          fmtY={metric === "performance" ? undefined : metric === "revenue" ? (v) => `${num(Math.round(v))} €` : (v) => num(Math.round(v))}
          fmtTip={f}
          points={pts.map((p) => ({ k: fmtShort(p.date), v: p.v }))}
          compare={showPrev ? pts.map((p) => p.prev) : undefined}
          tip={tip}
        />
        <details className="ana-how x-detail">
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted">
            {m.def} Oben steht {totals.kind === "avg" ? "der Durchschnitt der Arbeitstage" : "die Summe"} im Zeitraum bis heute, daneben
            {" "}{prevName} bis zum gleichen Tag. Gestrichelt: {prevName}, Tag für Tag an gleicher Stelle (der 3. Tag gegen den 3. Tag).
            Künftige Tage und Tage vor deinem ersten Eintrag bleiben leer, statt als 0 zu zählen.
          </p>
        </details>
      </div>
    </Card>
  );
}

/** Soll gegen Ist je Aufgabe im Zeitraum. */
function TargetCard({ L, dates, today }: { L: Ledger; dates: DateStr[]; today: DateStr }) {
  const rows = targetRows(L, dates, today);
  const counted = rows.filter((r) => r.target > 0);
  const met = counted.filter((r) => r.actual >= r.target).length;
  return (
    <Card title="Soll und Ist" sub="Je Aufgabe im Zeitraum bis heute" id="soll-ist" extra={<HideButton id="analyse.sollist" />}>
      <div className="cb">
        {counted.length > 0 && (
          <p className="ana-line"><b>{num(met)} von {num(counted.length)}</b> {counted.length === 1 ? "Aufgabe" : "Aufgaben"} im Soll</p>
        )}
        <TargetBars rows={rows} />
        <details className="ana-how x-detail">
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted">
            Ist: Summe deiner Zähler im Zeitraum bis heute. Soll: Tagessoll der Aufgabe an jedem Arbeitstag, mit der Fassung, die an dem Tag
            galt. Ruhetage und Tage vor deinem ersten Eintrag zählen nicht. Aufgaben, die einmal am Tag zählen, haben das Soll 1.
          </p>
        </details>
      </div>
    </Card>
  );
}

/** Kategorien und Output als Netz, mit den Zahlen dazu. */
function ProfileCard({ axes, vs, def }: { axes: ProfileAxis[]; vs: { long: string; prev: string }; def: string }) {
  return (
    <Card title="Leistungsprofil" sub={vs.long} id="profil" extra={<HideButton id="analyse.profil" />}>
      <div className="cb">
        <ProfileRadar axes={axes} label="Leistungsprofil im Vergleich" />
        {profileState(axes) === "ok" && (
          <div className="lgd ana-lgd">
            <span><i style={{ background: "var(--s2)" }} />Zeitraum</span>
            <span><i className="ln-dash" />{vs.prev}</span>
          </div>
        )}
        <div className="scroll">
          <table className="ana-tab">
            <thead>
              <tr><th>Bereich</th><th className="num">Zeitraum</th><th className="num">{vs.prev}</th></tr>
            </thead>
            <tbody>
              {axes.map((a) => (
                <tr key={a.id}>
                  <td>{a.label}<small>{a.basis}</small></td>
                  <td className="num">{pct(a.cur)}</td>
                  <td className="num">{pct(a.prev)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details className="ana-how x-detail">
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted">
            Je Kategorie der durchschnittliche Erfüllungsgrad ihrer Aufgaben an Arbeitstagen, wie die Tagesleistung, nur mit diesen Aufgaben.
            {" "}{def} Bereiche ohne Aufgaben und ohne Monatsziele fehlen im Netz, statt als 0 % zu erscheinen.
          </p>
        </details>
      </div>
    </Card>
  );
}

/** Eine Kennzahl mit Grundlage, für die Umsatzentwicklung. */
function Stat({ label, value, basis, trend }: { label: string; value: string; basis: string; trend?: ReactNode }) {
  return (
    <div className="ana-stat">
      <span className="ana-l">{label}</span>
      <span className="ana-v">{value}{trend}</span>
      <small>{basis}</small>
    </div>
  );
}

/** Umsatz je Monat mit Zielmarken und Kennzahlen dazu (PLUS). */
function RevenueCard({ L, goals, today, from }: { L: Ledger; goals: Goals; today: DateStr; from: DateStr | null }) {
  const r = revenueTrend(L, goals, today, from);
  const clientsName = closingName(L.closing, "clients");
  const y = parseDate(today).getFullYear();
  const { ytd, yearGoal, avgMonth, perClient, best } = r;
  // Legende und Monatswerte erst, wenn ein Monat im sichtbaren Verlauf liegt.
  const seen = r.months.some((mo) => mo.revenue != null);
  return (
    <Card title="Umsatzentwicklung" sub="Letzte 12 Monate, eine Säule je Monat" id="umsatz" extra={<HideButton id="analyse.umsatz" />}>
      <div className="cb">
        <div className="ana-stats">
          <Stat
            label={ytd.from > `${y}-01-01` ? `Seit ${fmtShort(ytd.from)}` : "Seit Jahresbeginn"} value={eur(ytd.revenue)}
            trend={comparable(ytd.revenue, ytd.prev) ? <Trend cur={ytd.revenue} prev={ytd.prev} /> : undefined}
            basis={ytd.prev != null
              ? `Vorjahr bis ${fmtShort(ytd.prevTo)}: ${eur(ytd.prev)}${ytd.prevSince ? `, erfasst erst ab ${fmtShort(ytd.prevSince)}` : ""}`
              : ytd.prevMissing ?? ""}
          />
          <Stat
            label={`Jahresziel ${y}`} value={yearGoal ? pct(ytd.revenue / yearGoal.goal) : "–"}
            basis={yearGoal
              ? `${eur(ytd.revenue)} von ${eur(yearGoal.goal)}, Summe aus ${yearGoal.months} ${yearGoal.months === 1 ? "Monatsziel" : "Monatszielen"}`
              : "Kein Umsatzziel gesetzt. Monatsziele setzt du unter Ziele."}
          />
          <Stat
            label="Ø je voller Monat" value={avgMonth.v == null ? "–" : eur(avgMonth.v)}
            basis={avgMonth.v == null ? "Noch kein voller Monat erfasst." : `aus ${count(avgMonth.months, "vollen Monat", "vollen Monaten")}`}
          />
          <Stat
            label="Umsatz je Abschluss" value={perClient.v == null ? "–" : eur(perClient.v)}
            basis={perClient.v == null ? `${clientsName}: in diesen Monaten noch keine gezählt.` : `${eur(perClient.revenue)} Umsatz, ${clientsName}: ${num(perClient.clients)}`}
          />
          <Stat label="Bester Monat" value={best ? eur(best.revenue ?? 0) : "–"} basis={best ? best.label : "Noch kein Umsatz erfasst."} />
        </div>
        <BarChart
          label="Umsatz je Monat" fmtY={(v) => `${num(Math.round(v))} €`}
          bars={r.months.map((mo) => ({
            k: mo.short, v: mo.revenue, target: mo.goal, partial: mo.partial,
            tip: `${mo.label}${mo.partial ? " bis heute" : ""}: ${mo.revenue == null ? "keine Einträge" : eur(mo.revenue)}`
              + `${mo.goal ? ` · Ziel ${eur(mo.goal)}` : ""}${mo.since ? ` · erfasst ab ${fmtShort(mo.since)}` : ""}`,
          }))}
        />
        {seen && (
          <div className="lgd ana-lgd">
            <span><i style={{ background: "var(--s1)" }} />Umsatz</span>
            <span><i className="sw-part" />laufender Monat</span>
            <span><i className="ln-goal" />Monatsziel</span>
          </div>
        )}
        {seen && <details className="ana-how x-detail">
          <summary className="mini">Monatswerte</summary>
          <div className="scroll">
            <table className="ana-tab">
              <thead><tr><th>Monat</th><th className="num">Umsatz</th><th className="num">Ziel</th><th className="num">{clientsName}</th></tr></thead>
              <tbody>
                {r.months.map((mo) => (
                  <tr key={mo.key}>
                    <td>{mo.label}{mo.partial && <small>bis heute</small>}{mo.since && <small>erfasst ab {fmtShort(mo.since)}</small>}</td>
                    <td className="num">{mo.revenue == null ? "–" : eur(mo.revenue)}</td>
                    <td className="num">{mo.goal ? eur(mo.goal) : "–"}</td>
                    <td className="num">{mo.revenue == null ? "–" : num(mo.clients)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>}
        <details className="ana-how x-detail">
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted">
            Umsatz und {clientsName} laut Tageseintrag, je Kalendermonat; der laufende Monat bis heute. Seit Jahresbeginn steht gegen das Vorjahr bis
            zum gleichen Tag. Jahresziel: Summe deiner Umsatz-Monatsziele dieses Jahres. Durchschnitt: nur volle Monate, ohne den laufenden und ohne
            angeschnittene. Umsatz je Abschluss: Umsatz der gezeigten Monate geteilt durch die {clientsName} darin. Monate vor deinem ersten
            Eintrag bleiben leer.
          </p>
        </details>
      </div>
    </Card>
  );
}

/** Kennzahl im Zeitraum, aufgeteilt und aufklappbar bis zum Tag. */
function DrillDown({ L, dates, today, openDay }: { L: Ledger; dates: DateStr[]; today: DateStr; openDay: (d: DateStr) => void }) {
  const [metric, setMetric] = useState<DrillMetric>("activity");
  const DRILL_METRICS = drillMetrics(L.closing);
  const [open, setOpen] = useState<string | null>(null);
  const d = drill(L.days, dates, metric, today);
  const f = (v: number) => fmtDrill(metric, v);
  const per = d.unit === "month" ? "Monat" : d.unit === "week" ? "Kalenderwoche" : "Tag";
  return (
    <div className="cb">
      <div className="drill-top">
        <div className="seg" role="group" aria-label="Kennzahl">
          {(Object.keys(DRILL_METRICS) as DrillMetric[]).map((m) => (
            <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}>{DRILL_METRICS[m].label}</button>
          ))}
        </div>
        <span className="tiny muted">Summe {f(d.total)} · je {per}</span>
      </div>
      {!d.groups.length ? (
        <Empty title="Noch nichts im Zeitraum">Der Zeitraum liegt in der Zukunft. Wähl oben einen anderen.</Empty>
      ) : (
        <div className="drill">
          {d.groups.map((g) => {
            const isOpen = open === g.key;
            const shown = g.days.filter((x) => x.value > 0);
            const other = g.days.length - shown.length;
            const rest = g.days.filter((x) => x.value === 0 && x.rest).length;
            const panel = `drill-${g.key}`;
            return (
              <Fragment key={g.key}>
                <button
                  type="button" className="drill-row" aria-expanded={isOpen} aria-controls={isOpen ? panel : undefined}
                  onClick={() => setOpen(isOpen ? null : g.key)}
                >
                  <span>{g.label}</span>
                  <span className="drill-bar" aria-hidden="true"><i style={{ width: `${d.max ? (g.value / d.max) * 100 : 0}%` }} /></span>
                  <b>{f(g.value)}</b>
                </button>
                {isOpen && (
                  <div className="drill-d" id={panel}>
                    {shown.length ? (
                      <ul>
                        {shown.map((x) => (
                          <li key={x.date}>
                            <b>{fmtLong(x.date)}</b>: {f(x.value)}
                            {x.parts.length > 0 && <span className="muted"> ({x.parts.map((p) => `${p.label} ${num(p.value)}`).join(", ")})</span>}
                            {" "}
                            <button type="button" className="linkbtn" onClick={() => openDay(x.date)}>Tag öffnen</button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="tiny muted" style={{ margin: 0 }}>Nichts eingetragen in diesem Abschnitt.</p>
                    )}
                    {shown.length > 0 && other > 0 && (
                      <p className="tiny muted" style={{ margin: "6px 0 0" }}>
                        {other} {other === 1 ? "weiterer Tag" : "weitere Tage"} ohne Eintrag{rest ? `, davon ${rest} ${rest === 1 ? "Ruhetag" : "Ruhetage"}` : ""}.
                      </p>
                    )}
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      <p className="tiny muted x-detail" style={{ margin: "10px 0 0" }}>
        {DRILL_METRICS[metric].def} Gezählt werden Tage bis heute. Über 62 Tage wird nach Monaten gruppiert, über 14 nach Kalenderwochen, sonst nach Tagen.
      </p>
    </div>
  );
}

/** Kanal-Erfolg und Jahres-Heatmap der Aktivität. */
function PremiumAnalytics({ L, today, openDay }: { L: Ledger; today: DateStr; openDay: (d: DateStr) => void }) {
  const access = useAccess();
  const from = access ? historyFrom(access.ent, today) : null;
  const y = parseDate(today).getFullYear();
  // Kanal-Erfolg über 90 Tage, aber nie weiter zurück als der Verlauf des Tarifs.
  const span = from ? Math.min(90, daysBetween(from, today) + 1) : 90;
  const success = channelSuccess(L, today, span);
  const best = Math.max(0, ...success.map((c) => c.per100 ?? 0));
  const cell = (d: DateStr) => {
    if (from && d < from) return { level: 0 as const, rest: false, text: "älter als der Verlauf deines Tarifs" };
    const rest = isRest(L.days, d);
    const h = activityHeat(L, d);
    return {
      level: h.level, rest: rest && h.value === 0,
      text: rest && h.value === 0 ? "Ruhetag" : `${num(h.value)} Kontaktversuche${h.goal ? ` von ${num(h.goal)}` : ""}`,
    };
  };
  return (
    <>
      <Section id="analyse.kanalerfolg">
        <Card title="Kanal-Erfolg" sub={`Termine je 100 Kontaktversuche, letzte ${span} Tage`} extra={<HideButton id="analyse.kanalerfolg" />}>
          {!success.some((c) => c.activity > 0) ? (
            <Empty title="Noch keine Aktivität">Trag Akquise in der Tagesplanung ein, dann siehst du hier, welcher Kanal dir am meisten Termine bringt.</Empty>
          ) : (
            <div className="cb">
              <ul className="drill succ" aria-label="Kanal-Erfolg">
                {success.filter((c) => c.activity > 0).map((c) => (
                  <li key={c.id} className="drill-row static">
                    <span>{c.name}</span>
                    <span className="drill-bar" aria-hidden="true"><i style={{ width: `${best && c.per100 != null ? (c.per100 / best) * 100 : 0}%` }} /></span>
                    <b>{c.per100 == null ? "–" : num1(c.per100)}</b>
                    <small>
                      {c.per100 == null
                        ? `${num(c.activity)} Kontaktversuche, zu wenig für eine Quote (ab 10)`
                        : `${num(c.appointments)} Termine aus ${num(c.activity)} Kontaktversuchen`}
                    </small>
                  </li>
                ))}
              </ul>
              <p className="tiny muted x-detail" style={{ margin: "10px 0 0" }}>
                Rechnung: Termine des Kanals ÷ Kontaktversuche des Kanals × 100. Ein Kanal bekommt erst ab 10 Kontaktversuchen eine Quote, damit Zufälle nicht wie Trends aussehen.
              </p>
            </div>
          )}
        </Card>
      </Section>

      <Section id="analyse.jahr">
        <Card
          title={`Aktivität ${y}`} sub="Kontaktversuche je Tag gegen dein Tagesziel der Kanal-Aufgaben. Auswählen öffnet den Tag." className="mt x-detail"
          extra={<HideButton id="analyse.jahr" />}
        >
          <div className="cb">
            <div className="yhm">
              <YearHeatmap year={y} today={today} cell={cell} onPick={openDay} label={`Aktivität ${y}`} />
            </div>
            <MonthCalendar today={today} cell={cell} onPick={openDay} label="Aktivität" />
            <p className="tiny muted x-detail" style={{ margin: "8px 0 0" }}>
              Volle Farbe heißt: Tagesziel deiner Kanal-Aufgaben (Online, Offline, TTV, Calls) erreicht. Ohne Kanal-Aufgaben zeigt eine mittlere Stufe nur, dass etwas eingetragen ist.
            </p>
          </div>
        </Card>
      </Section>
    </>
  );
}

/** Beispielansicht mit erfundenen Zahlen für den gesperrten Zustand. */
function DrillDemo() {
  const rows: [string, number][] = [["KW 49", 64], ["KW 50", 88], ["KW 51", 52], ["KW 52", 100]];
  return (
    <div className="drill" style={{ width: "100%" }}>
      {rows.map(([l, v]) => (
        <div key={l} className="drill-row static">
          <span>{l}</span>
          <span className="drill-bar"><i style={{ width: `${v}%` }} /></span>
          <b>{Math.round(v * 1.4)}</b>
        </div>
      ))}
    </div>
  );
}

function ConversionDemo() {
  const rows: [string, string][] = [["Online", "9,4"], ["Calls", "7,1"], ["Offline", "4,0"]];
  return (
    <div className="drill" style={{ width: "100%" }}>
      {rows.map(([l, v], i) => (
        <div key={l} className="drill-row static">
          <span>{l}</span>
          <span className="drill-bar"><i style={{ width: `${100 - i * 28}%` }} /></span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}

/**
 * Eine Quote mit offengelegter Grundlage: Wert, Zähler und Nenner in Worten,
 * und auf Wunsch die Rechnung. Ohne Nenner steht „–“ statt einer Null.
 */
function QuotaCard(props: {
  /** Bereich, über den sich die Karte ausblenden lässt */
  hide: SectionKey;
  title: string;
  quota: Quota;
  basis: (a: number, b: number) => string;
  /** Text ohne Datengrundlage */
  empty?: string;
  format?: (v: number) => string;
  bar?: boolean;
}) {
  const { quota: o } = props;
  const value = o.v == null ? "–" : (props.format ?? pct)(o.v);
  return (
    <Section id={props.hide}>
      <section className="card qcard" aria-label={props.title}>
        <div className="ch">
          <h3>{props.title}</h3>
          <HideButton id={props.hide} />
        </div>
        <div className="cb">
          <div className="qv">{value}</div>
          <div className="tiny muted" style={{ marginTop: 5 }}>
            {o.v == null ? props.empty ?? "noch keine Datengrundlage" : props.basis(o.a, o.b ?? 0)}
          </div>
          {props.bar && o.v != null && (
            <div className="bar2" aria-hidden="true"><i className="gold" style={{ width: `${Math.min(100, o.v * 100)}%` }} /></div>
          )}
          <details className="x-detail" style={{ marginTop: 9 }}>
            <summary className="mini">So wird gerechnet</summary>
            <p className="mini muted" style={{ margin: "5px 0 0" }}>{o.def}</p>
          </details>
        </div>
      </section>
    </Section>
  );
}

function ChannelTable({ channels }: { channels: ReturnType<typeof quotas>["kanal"] }) {
  const active = channels.filter((c) => c.activity > 0).sort((a, b) => (b.q ?? 0) - (a.q ?? 0));
  if (!active.length) {
    return <Empty title="Noch keine Aktivität">Trag Akquise in der Tagesplanung ein, dann stehen die Kanäle hier nebeneinander.</Empty>;
  }
  const bestQ = Math.max(...active.map((c) => c.q ?? 0));
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Kanal</th>
            <th className="num">Kontaktversuche</th>
            <th className="num">Termine</th>
            <th className="num">Terminierungsquote</th>
            <th><span className="sr-only">Vergleich</span></th>
          </tr>
        </thead>
        <tbody>
          {active.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td className="num">{num(c.activity)}</td>
              <td className="num">{num(c.appointments)}</td>
              <td className="num" style={{ fontWeight: 700 }}>{pct(c.q)}</td>
              <td style={{ width: "36%", minWidth: 90 }}>
                <div className="bar2" aria-hidden="true">
                  <i className={c.q === bestQ && bestQ > 0 ? "gold" : ""} style={{ width: `${bestQ > 0 ? ((c.q ?? 0) / bestQ) * 100 : 0}%` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
