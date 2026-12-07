"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";
import { daysBetween, fmtLong, fmtShort, parseDate, type DateStr } from "@/lib/domain/dates";
import { activityHeat, drill, DRILL_METRICS, fmtDrill, type DrillMetric } from "@/lib/domain/drill";
import { eur, num, num1, pct } from "@/lib/domain/format";
import { channelSuccess } from "@/lib/domain/intelligence";
import { appointmentTotal, isRest, outcomeOf, perfOver, sumActivity, sumOutcome, type Ledger } from "@/lib/domain/performance";
import { BOTTLENECK_MIN, funnel, quotas, stageConversion, type FunnelStep, type Quota } from "@/lib/domain/quotas";
import type { Contact } from "@/lib/domain/contacts";
import { useAccess } from "@/lib/plans/client";
import { historyFrom } from "@/lib/plans/history";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import type { StoreSnapshot } from "@/lib/store/local";
import { selectDay } from "@/lib/store/selected-day";
import { LineChart, MonthCalendar, YearHeatmap } from "../charts";
import { Locked } from "../plan/Gate";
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

function AnalyticsView({ s, today, openDay }: { s: StoreSnapshot; today: DateStr; openDay: (d: DateStr) => void }) {
  const { dates, cmp, vs } = useSpan(today);
  const L = ledgerOf(s);
  const contacts = s.state.data.contacts;
  const q = quotas(L.days, contacts, dates);
  const actCur = sumActivity(L.days, cmp.cur);
  const actPrev = sumActivity(L.days, cmp.prev);
  const outCur = sumOutcome(L.days, cmp.cur);
  const outPrev = sumOutcome(L.days, cmp.prev);
  const perf = perfOver(L, dates, today);
  const kpi = (n: number, cur: number, prev: number, f: (v: number) => string = num) => ({
    value: f(n), sub: vs.short, trend: <Trend cur={cur} prev={prev} />,
  });

  return (
    <>
      <SpanPicker today={today} />
      <p className="tiny muted" style={{ margin: "0 0 12px" }}>
        Aktivität ist nicht Ergebnis. Die obere Reihe zählt, was du getan hast, die Quoten darunter, was dabei
        herauskam. Jede Quote nennt Zähler und Nenner und unter „So wird gerechnet“ ihre Rechnung.
      </p>

      <div className="kpis">
        <Kpi area="inp" label="Kontaktversuche" {...kpi(q.activity.total, actCur.total, actPrev.total)} />
        <Kpi area="out" label="Termine" {...kpi(q.outcome.appointments, outCur.appointments, outPrev.appointments)} />
        <Kpi area="out" label="Mandanten" {...kpi(q.outcome.clients, outCur.clients, outPrev.clients)} />
        <Kpi area="out" label="Vertriebspartner" {...kpi(q.outcome.partners, outCur.partners, outPrev.partners)} />
        <Kpi area="out" label="Umsatz" {...kpi(q.outcome.revenue, outCur.revenue, outPrev.revenue, eur)} />
      </div>

      <div className="qgrid mt">
        <QuotaCard
          title="Terminierungsquote" quota={q.terminierung} scope="Zeitraum" bar
          basis={(a, b) => `${count(a, "Termin", "Termine")} aus ${count(b, "Kontaktversuch", "Kontaktversuchen")}`}
        />
        <QuotaCard
          title="Rückmeldequote" quota={q.rueckmeldung} scope="Gesamtbestand" bar
          basis={(a, b) => `${num(a)} von ${num(b)} Kontaktierten im Gespräch`}
        />
        <QuotaCard
          title="Abschlussquote" quota={q.abschluss} scope="Gesamtbestand" bar
          basis={(a, b) => `${num(a)} von ${count(b, "Kontakt", "Kontakten")} mit Termin gewonnen`}
        />
        <QuotaCard
          title="Kontakte je Mandant" quota={q.proMandant} scope="Gesamtbestand" format={num1}
          basis={(a, b) => `${count(a, "Kontaktierter", "Kontaktierte")} auf ${count(b, "Mandant", "Mandanten")}`}
        />
        <QuotaCard
          title="Kontakte je Vertriebspartner" quota={q.proVp} scope="Gesamtbestand" format={num1}
          basis={(a, b) => `${count(a, "Kontaktierter", "Kontaktierte")} auf ${count(b, "Vertriebspartner", "Vertriebspartner")}`}
        />
        <QuotaCard
          title="Erstkontakt bis Abschluss" quota={q.dauer} scope="Gesamtbestand"
          format={(v) => count(Math.round(v), "Tag", "Tage")}
          basis={(a) => `Durchschnitt aus ${count(a, "Abschluss", "Abschlüssen")}`}
        />
        <QuotaCard
          title="Zielerreichungsquote" scope="Zeitraum" bar
          quota={{
            v: perf?.pct ?? null, a: perf?.days ?? 0, b: null,
            def: "Durchschnittlicher gewichteter Erfüllungsgrad deiner Tagesziele über alle vergangenen Arbeitstage im Zeitraum. Ruhetage und Tage vor deinem ersten Eintrag zählen nicht mit.",
          }}
          basis={(a) => `über ${count(a, "Arbeitstag", "Arbeitstage")}`}
        />
      </div>

      <Card title="Termine und Umsatz im Verlauf" className="mt">
        <div className="cb">
          <LineChart
            label="Termine im Verlauf" area color="var(--s2)"
            fmtY={(v) => num(Math.round(v))} fmtTip={(v) => count(v, "Termin", "Termine")}
            points={dates.map((d) => ({ k: fmtShort(d), v: d > today ? null : appointmentTotal(outcomeOf(L.days, d)) }))}
          />
          {dates.some((d) => d <= today && outcomeOf(L.days, d).revenue > 0) && (
            <>
              <div className="tiny muted" style={{ marginTop: 10 }}>Umsatz</div>
              <LineChart
                label="Umsatz im Verlauf" area color="var(--s1)" height={180}
                fmtY={(v) => `${num(Math.round(v))} €`} fmtTip={eur}
                points={dates.map((d) => ({ k: fmtShort(d), v: d > today ? null : outcomeOf(L.days, d).revenue }))}
              />
            </>
          )}
        </div>
      </Card>

      {/* PLUS: ein gemeinsamer, ruhiger Hinweis statt drei gesperrter Karten. */}
      <div className="mt">
        <Locked feature="analytics.advanced" title="Erweiterte Auswertung" preview={<FunnelDemo />}>
          <Card title="Drill-down" sub="Vom Zeitraum bis zum einzelnen Tag" className="drill-card">
            <DrillDown L={L} dates={dates} today={today} openDay={openDay} />
          </Card>

          <Card title="Akquise-Kanäle im Vergleich" sub="Termine je Kontaktversuch, nur Kanäle mit Aktivität im Zeitraum" className="mt">
            <ChannelTable channels={q.kanal} />
          </Card>

          <Card title="Vertriebstrichter" sub="Gesamtbestand der NPL, unabhängig vom Zeitraum. In Klammern der Anteil an der Stufe davor." className="mt">
            <div className="cb"><Funnel steps={funnel(contacts)} /></div>
          </Card>
        </Locked>
      </div>

      <div className="mt">
        <Locked feature="analytics.premium" title="Premium-Auswertung" preview={<ConversionDemo />}>
          <PremiumAnalytics L={L} contacts={contacts} today={today} openDay={openDay} />
        </Locked>
      </div>
    </>
  );
}

/** Kennzahl im Zeitraum, aufgeteilt und aufklappbar bis zum Tag. */
function DrillDown({ L, dates, today, openDay }: { L: Ledger; dates: DateStr[]; today: DateStr; openDay: (d: DateStr) => void }) {
  const [metric, setMetric] = useState<DrillMetric>("activity");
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
      <p className="tiny muted" style={{ margin: "10px 0 0" }}>
        {DRILL_METRICS[metric].def} Gezählt werden Tage bis heute. Über 62 Tage wird nach Monaten gruppiert, über 14 nach Kalenderwochen, sonst nach Tagen.
      </p>
    </div>
  );
}

/** Konversion über alle Stufen, Kanal-Erfolg und Jahres-Heatmap der Aktivität. */
function PremiumAnalytics({ L, contacts, today, openDay }: { L: Ledger; contacts: readonly Contact[]; today: DateStr; openDay: (d: DateStr) => void }) {
  const access = useAccess();
  const from = access ? historyFrom(access.ent, today) : null;
  const y = parseDate(today).getFullYear();
  const { steps, bottleneck } = stageConversion(contacts);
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
      <Card title="Konversion über alle Stufen" sub="Gesamtbestand der Namensliste: wer wie weit gekommen ist">
        {!steps[0].value ? (
          <Empty title="Noch keine Kontakte">Trag Kontakte in der Namensliste ein, dann steht hier, wo sie hängen bleiben.</Empty>
        ) : (
          <div className="cb">
            <ol className="fun conv" aria-label="Konversion über alle Stufen">
              {steps.map((st, i) => (
                <li key={st.label} className={i === bottleneck ? "neck" : undefined}>
                  <span className="fun-l">{st.label}</span>
                  <span className="fun-b" aria-hidden="true">
                    <i style={{ width: `${Math.max(1.5, (st.fromStart ?? 0) * 100)}%`, background: `var(--f${Math.min(5, i + 1)})` }} />
                  </span>
                  <span className="fun-v">{num(st.value)}</span>
                  <small className="fun-s">
                    {i === 0
                      ? "Start: alle Kontakte"
                      : `${pct(st.fromPrev)} von ${steps[i - 1].label} · ${pct(st.fromStart)} vom Start · ${num(st.lost)} nicht weiter`}
                    {i === bottleneck && <span className="pill w">Engpass</span>}
                  </small>
                </li>
              ))}
            </ol>
            <p className="tiny muted" style={{ margin: "10px 0 0" }}>
              {bottleneck != null
                ? `Engpass: ${steps[bottleneck - 1].label} → ${steps[bottleneck].label}. Hier kommen anteilig die wenigsten weiter (${pct(steps[bottleneck].fromPrev)}). `
                : `Einen Engpass nennt die Auswertung, sobald auf einer Stufe mindestens ${BOTTLENECK_MIN} Kontakte stehen. `}
              Gezählt wird die höchste Stufe, die ein Kontakt je erreicht hat; „vom Start“ bezieht sich auf alle Kontakte der Liste.
            </p>
          </div>
        )}
      </Card>

      <Card title="Kanal-Erfolg" sub={`Termine je 100 Kontaktversuche, letzte ${span} Tage`} className="mt">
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
            <p className="tiny muted" style={{ margin: "10px 0 0" }}>
              Rechnung: Termine des Kanals ÷ Kontaktversuche des Kanals × 100. Ein Kanal bekommt erst ab 10 Kontaktversuchen eine Quote, damit Zufälle nicht wie Trends aussehen.
            </p>
          </div>
        )}
      </Card>

      <Card title={`Aktivität ${y}`} sub="Kontaktversuche je Tag gegen dein Tagesziel der Kanal-Aufgaben. Auswählen öffnet den Tag." className="mt">
        <div className="cb">
          <div className="yhm">
            <YearHeatmap year={y} today={today} cell={cell} onPick={openDay} label={`Aktivität ${y}`} />
          </div>
          <MonthCalendar today={today} cell={cell} onPick={openDay} label="Aktivität" />
          <p className="tiny muted" style={{ margin: "8px 0 0" }}>
            Volle Farbe heißt: Tagesziel deiner Kanal-Aufgaben (Online, Offline, TTV, Calls) erreicht. Ohne Kanal-Aufgaben zeigt eine mittlere Stufe nur, dass etwas eingetragen ist.
          </p>
        </div>
      </Card>
    </>
  );
}

/** Beispielansicht mit erfundenen Zahlen für den gesperrten Zustand. */
function FunnelDemo() {
  const rows: [string, number][] = [["Kontakte", 100], ["Gespräche", 62], ["Termine", 34], ["Abschlüsse", 14]];
  return (
    <ol className="fun" style={{ width: "100%" }}>
      {rows.map(([l, v], i) => (
        <li key={l}>
          <span className="fun-l">{l}</span>
          <span className="fun-b"><i style={{ width: `${v}%`, background: `var(--f${i + 1})` }} /></span>
          <span className="fun-v">{v}</span>
        </li>
      ))}
    </ol>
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
  title: string;
  quota: Quota;
  scope: "Zeitraum" | "Gesamtbestand";
  basis: (a: number, b: number) => string;
  format?: (v: number) => string;
  bar?: boolean;
}) {
  const { quota: o } = props;
  const value = o.v == null ? "–" : (props.format ?? pct)(o.v);
  return (
    <section className="card qcard" aria-label={props.title}>
      <div className="ch">
        <h3>{props.title}</h3>
        <span className="pill n" style={{ marginLeft: "auto" }}>{props.scope}</span>
      </div>
      <div className="cb">
        <div className="qv">{value}</div>
        <div className="tiny muted" style={{ marginTop: 5 }}>
          {o.v == null ? "noch keine Datengrundlage" : props.basis(o.a, o.b ?? 0)}
        </div>
        {props.bar && o.v != null && (
          <div className="bar2" aria-hidden="true"><i className="gold" style={{ width: `${Math.min(100, o.v * 100)}%` }} /></div>
        )}
        <details style={{ marginTop: 9 }}>
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted" style={{ margin: "5px 0 0" }}>{o.def}</p>
        </details>
      </div>
    </section>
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

/** Trichter als Liste mit Balken: bleibt auch am Handy lesbar. */
function Funnel({ steps }: { steps: FunnelStep[] }) {
  const top = steps[0]?.value ?? 0;
  if (!top) return <Empty title="Noch keine Kontakte">Trag Kontakte in der NPL ein, dann füllt sich der Trichter.</Empty>;
  return (
    <ol className="fun" aria-label="Vertriebstrichter">
      {steps.map((st, i) => {
        const before = i > 0 ? steps[i - 1].value : 0;
        const share = i > 0 && before > 0 ? Math.round((st.value / before) * 100) : null;
        return (
          <li key={st.label}>
            <span className="fun-l">{st.label}</span>
            <span className="fun-b" aria-hidden="true">
              <i style={{ width: `${Math.max(1.5, (st.value / top) * 100)}%`, background: `var(--f${Math.min(5, i + 1)})` }} />
            </span>
            <span className="fun-v">
              {num(st.value)}
              {share != null && <small> ({share} %)</small>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
