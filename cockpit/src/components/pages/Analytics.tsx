"use client";

import { fmtShort, type DateStr } from "@/lib/domain/dates";
import { eur, num, num1, pct } from "@/lib/domain/format";
import { appointmentTotal, outcomeOf, perfOver, sumActivity, sumOutcome } from "@/lib/domain/performance";
import { funnel, quotas, type FunnelStep, type Quota } from "@/lib/domain/quotas";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import type { StoreSnapshot } from "@/lib/store/local";
import { LineChart } from "../charts";
import { SpanPicker, useSpan } from "../SpanPicker";
import { Card, Empty, Kpi, Trend } from "../ui";
import { Skeleton } from "../Skeleton";

/** Zahl mit passendem Wort: 1 Termin, 2 Termine. */
const count = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

export default function Analytics() {
  const s = useStore();
  const today = useToday();
  if (!s || !today) return <Skeleton />;
  return <AnalyticsView s={s} today={today} />;
}

function AnalyticsView({ s, today }: { s: StoreSnapshot; today: DateStr }) {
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

      <Card title="Akquise-Kanäle im Vergleich" sub="Termine je Kontaktversuch, nur Kanäle mit Aktivität im Zeitraum" className="mt">
        <ChannelTable channels={q.kanal} />
      </Card>

      <Card title="Vertriebstrichter" sub="Gesamtbestand der NPL, unabhängig vom Zeitraum. In Klammern der Anteil an der Stufe davor." className="mt">
        <div className="cb"><Funnel steps={funnel(contacts)} /></div>
      </Card>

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
    </>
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
