"use client";

/**
 * Website-Statistik: Besuche, Funnels, Quellen und Kampagnen der Homepage,
 * dazu ein Kalender für die Entwicklung Tag für Tag und Monat für Monat.
 *
 * Die Zahlen kommen vom Worker (GET /api/admin/website). Er prüft bei jeder
 * Anfrage selbst, ob das Konto Admin ist; der Browser zeigt nur an. Alle
 * Rechnungen stehen in lib/domain/website.ts und sind dort getestet.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LineChart } from "@/components/charts";
import { Card, Empty, Kpi, Trend } from "@/components/ui";
import { Skeleton } from "@/components/Skeleton";
import { WebsiteDemoBanner, WebsiteDemoButton, websiteDemo } from "@/components/plan/TestTools";
import { ApiError, refreshMe } from "@/lib/account/api";
import { ACCOUNTS_ENABLED, SITE_URL } from "@/lib/account/config";
import { useSession } from "@/lib/account/session";
import { websiteStats } from "@/lib/account/website";
import { addDays, daysInMonth, fmtLong, fmtShort, parseDate, WEEKDAYS, weekdayShort, type DateStr } from "@/lib/domain/dates";
import { num, num1, pct, pct1 } from "@/lib/domain/format";
import {
  campaignRows, clickRows, countText, countryName, deviceName, FUNNEL_MIN, leadsByForm, level, METRICS, monthGrid,
  monthSummary, monthTitle, pageRows, perDay, periodFor, shares, sourceName, SPANS, websiteFunnels, websiteKpis,
  websiteSeries, yearMonths, yearOf,
  type DayStat, type Metric, type ShareRow, type SpanId, type WebsiteData, type WebsiteFunnel, type WebsiteQuery,
} from "@/lib/domain/website";
import { useToday } from "@/lib/store/hooks";

type Loader = (q: WebsiteQuery) => Promise<WebsiteData>;
type Cached = Loader & { clear: () => void };

/** Merkt sich Antworten, solange die Seite offen ist; „Aktualisieren“ leert den Speicher. */
function cachedLoader(load: Loader): Cached {
  const memo = new Map<string, Promise<WebsiteData>>();
  const get = (q: WebsiteQuery) => {
    const key = `${q.from}|${q.to}|${q.since ?? q.from}`;
    let p = memo.get(key);
    if (!p) {
      p = load(q);
      memo.set(key, p);
      // Fehler nicht merken, damit „Erneut versuchen“ wirklich neu fragt.
      p.catch(() => memo.delete(key));
    }
    return p;
  };
  return Object.assign(get, { clear: () => memo.clear() });
}

const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(e instanceof Error ? e.message : "Das hat nicht geklappt.", 0));

/**
 * Lädt einen Zeitraum; `version` erzwingt neues Laden nach „Aktualisieren“.
 * Mit `keep` bleibt die vorige Antwort stehen, bis die neue da ist: So bleiben
 * Karten und ihre Auswahl (Kennzahl, Kalendermonat) beim Zeitraumwechsel erhalten.
 */
function useWebsite(load: Loader, from: DateStr | null, to: DateStr | null, since: DateStr | null, version: number, keep = false) {
  const key = from && to ? `${from}|${to}|${since ?? from}|${version}` : null;
  const [state, setState] = useState<{ key: string; data?: WebsiteData; error?: ApiError } | null>(null);
  useEffect(() => {
    if (!key || !from || !to) return;
    let live = true;
    load({ from, to, since: since ?? from }).then(
      (data) => live && setState({ key, data }),
      (e: unknown) => live && setState({ key, error: asApiError(e) }),
    );
    return () => {
      live = false;
    };
  }, [key, load, from, to, since]);
  const cur = state?.key === key ? state : null;
  const stale = keep && !cur && state?.data ? state.data : null;
  return { data: cur?.data ?? stale, error: cur?.error ?? null, loading: !cur };
}

const rangeText = (from: DateStr, to: DateStr) =>
  from.slice(0, 4) === to.slice(0, 4) ? `${fmtShort(from)} – ${fmtShort(to)} ${to.slice(0, 4)}` : `${fmtShort(from)} ${from.slice(0, 4)} – ${fmtShort(to)} ${to.slice(0, 4)}`;
const weekdayLong = (d: DateStr) => parseDate(d).toLocaleDateString("de-DE", { weekday: "long" });
const metricName = (m: Metric) => METRICS.find((x) => x.v === m)!.name;

function MetricSeg({ value, onChange, label }: { value: Metric; onChange: (m: Metric) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {METRICS.map((m) => (
        <button key={m.v} type="button" aria-pressed={value === m.v} onClick={() => onChange(m.v)}>{m.name}</button>
      ))}
    </div>
  );
}

// ---------- Kennzahlen ----------

function Kpis({ data }: { data: WebsiteData }) {
  const k = websiteKpis(data);
  const forms = leadsByForm(data.totals);
  const before = (v: number | undefined) => (k.prev ? `davor ${num(v ?? 0)}` : "davor nicht gezählt");
  return (
    <>
      <div className="kpis">
        <Kpi label="Besuche" value={num(k.cur.e)} sub={before(k.prev?.e)} trend={<Trend cur={k.cur.e} prev={k.prev?.e} />} />
        <Kpi label="Seitenaufrufe" value={num(k.cur.v)} sub={before(k.prev?.v)} trend={<Trend cur={k.cur.v} prev={k.prev?.v} />} />
        <Kpi
          label="Anfragen" value={num(k.cur.l)} trend={<Trend cur={k.cur.l} prev={k.prev?.l} />}
          sub={`Termin ${num(forms.termin)} · Leitfaden ${num(forms.leitfaden)} · Check ${num(forms["finanz-check"])}`}
        />
        <Kpi
          label="Anfragequote" value={pct1(k.quote)}
          sub={<>{countText(k.cur.l, "l")} auf {countText(k.cur.e, "e")}{k.prev && <> · davor {pct1(k.prevQuote)}</>}</>}
        />
        <Kpi
          label="Kalender geöffnet" value={num(k.cur.k)} trend={<Trend cur={k.cur.k} prev={k.prev?.k} />}
          sub={`nach ${num(forms.termin)} ${forms.termin === 1 ? "Terminanfrage" : "Terminanfragen"}`}
        />
      </div>
      <p className="ws-note">
        Anfragequote: gesendete Formulare geteilt durch Besuche im selben Zeitraum. „Davor“ und die Pfeile vergleichen mit dem gleich langen Zeitraum direkt davor.
        {k.countedFrom && <> Gezählt wird erst seit {fmtLong(k.countedFrom)}; die Tage davor fehlen, statt als 0 zu zählen.</>}
      </p>
    </>
  );
}

// ---------- Verlauf ----------

function TrendCard({ data, today }: { data: WebsiteData; today: DateStr }) {
  const [metric, setMetric] = useState<Metric>("e");
  const [showPrev, setShowPrev] = useState(true);
  const { points, unit } = websiteSeries(data);
  const k = websiteKpis(data);
  const hasPrev = points.some((p) => p.prev);
  const cmp = showPrev && hasPrev;
  const val = (s: DayStat | null) => (s ? s[metric] : null);
  const per = unit === "day" ? "Tag" : "Woche";
  const tip = (i: number) => {
    const p = points[i];
    const head = unit === "day" ? `${weekdayShort(p.start)} ${p.range}${p.start === today ? " (bis jetzt)" : ""}` : `Woche ${p.range}`;
    const cur = `${head}: ${p.cur ? countText(p.cur[metric], metric) : "nicht gezählt"}`;
    return cmp && p.prevRange ? `${cur} · Vorzeitraum (${p.prevRange}): ${p.prev ? countText(p.prev[metric], metric) : "nicht gezählt"}` : cur;
  };
  return (
    <Card title="Verlauf" sub={`${metricName(metric)} je ${per}`} className="mt" id="verlauf">
      <div className="cb">
        <div className="ana-top">
          <MetricSeg value={metric} onChange={setMetric} label="Kennzahl im Verlauf" />
          {hasPrev && (
            <label className="ck">
              <input type="checkbox" checked={showPrev} onChange={(e) => setShowPrev(e.target.checked)} />
              Vorzeitraum gestrichelt
            </label>
          )}
        </div>
        <p className="ana-line" role="status">
          <b>{countText(k.cur[metric], metric)}</b> im Zeitraum
          {k.prev && <Trend cur={k.cur[metric]} prev={k.prev[metric]} />}
          <span className="ana-vs">Vorzeitraum: {k.prev ? countText(k.prev[metric], metric) : "noch nicht vollständig gezählt"}</span>
        </p>
        {points.some((p) => p.cur) ? (
          <>
            <LineChart
              label={`${metricName(metric)} je ${per}`} area color={metric === "l" ? "var(--s1)" : "var(--s2)"}
              fmtY={(v) => num(Math.round(v))} fmtTip={(v) => countText(Math.round(v), metric)}
              points={points.map((p) => ({ k: p.k, v: val(p.cur) }))}
              compare={cmp ? points.map((p) => val(p.prev)) : undefined}
              tip={tip}
            />
            {cmp && (
              <div className="lgd ana-lgd">
                <span><i style={{ background: metric === "l" ? "var(--s1)" : "var(--s2)" }} />Zeitraum</span>
                <span><i className="ln-dash" />Vorzeitraum</span>
              </div>
            )}
          </>
        ) : (
          <Empty title={`Noch keine ganze ${per} gezählt`}>Sobald genug Tage gezählt sind, erscheint hier der Verlauf.</Empty>
        )}
        <details className="ana-how">
          <summary className="mini">So wird gerechnet</summary>
          <p className="mini muted">
            Je {per} die Summe. Bis 90 Tage zeigt der Verlauf jeden Tag, darüber ganze Wochen, rückwärts ab heute gezählt. Gestrichelt: der gleich
            lange Zeitraum davor, Punkt für Punkt an gleicher Stelle. Heute zählt bis jetzt. Tage und Wochen, die noch nicht ganz gezählt wurden,
            bleiben leer, statt als Einbruch zu erscheinen.
          </p>
        </details>
      </div>
    </Card>
  );
}

// ---------- Kalender ----------

type Ym = { y: number; m: number };
const ymIndex = (x: Ym) => x.y * 12 + x.m;
const fromIndex = (i: number): Ym => ({ y: Math.floor(i / 12), m: i - Math.floor(i / 12) * 12 });
const ymOf = (d: DateStr): Ym => ({ y: yearOf(d), m: parseDate(d).getMonth() });

function CalendarCard({ load, today, first, version }: { load: Loader; today: DateStr; first: DateStr | null; version: number }) {
  const now = ymOf(today);
  const [view, setView] = useState<"month" | "year">("month");
  const [metric, setMetric] = useState<Metric>("e");
  const [cursor, setCursor] = useState<Ym>(now);
  const [selected, setSelected] = useState<DateStr | null>(null);
  const min = first ? ymOf(first) : now;
  // Ein Abruf je Jahr, mit dem Dezember davor für den Vergleich im Januar.
  const yearEnd = `${cursor.y}-12-31`;
  const { data, error } = useWebsite(load, `${cursor.y - 1}-12-01`, yearEnd < today ? yearEnd : today, null, version);

  const go = (next: Ym) => {
    setCursor(next);
    setSelected(null);
  };
  const canPrev = view === "month" ? ymIndex(cursor) > ymIndex(min) : cursor.y > min.y;
  const canNext = view === "month" ? ymIndex(cursor) < ymIndex(now) : cursor.y < now.y;
  const shift = (n: number) => {
    if (view === "month") go(fromIndex(ymIndex(cursor) + n));
    else go({ y: cursor.y + n, m: n < 0 ? 11 : 0 });
  };
  const title = view === "month" ? monthTitle(cursor.y, cursor.m) : String(cursor.y);

  return (
    <Card title="Kalender" sub="Entwicklung Tag für Tag und Monat für Monat" className="mt" id="kalender">
      <div className="cb">
        <div className="wcal-top">
          <div className="seg" role="group" aria-label="Ansicht">
            <button type="button" aria-pressed={view === "month"} onClick={() => setView("month")}>Monat</button>
            <button
              type="button" aria-pressed={view === "year"}
              onClick={() => {
                setView("year");
                setSelected(null);
              }}
            >
              Jahr
            </button>
          </div>
          <MetricSeg value={metric} onChange={setMetric} label="Kennzahl im Kalender" />
        </div>
        <div className="wcal-h">
          <button type="button" className="btn sec sm" aria-label={view === "month" ? "Vormonat" : "Vorjahr"} disabled={!canPrev} onClick={() => shift(-1)}>‹</button>
          <b aria-live="polite">{title}</b>
          <button type="button" className="btn sec sm" aria-label={view === "month" ? "Folgemonat" : "Folgejahr"} disabled={!canNext} onClick={() => shift(1)}>›</button>
        </div>
        {error ? (
          <p className="form-msg bad" role="alert">{error.message}</p>
        ) : !data ? (
          <p className="tiny muted" role="status">Lade Kalender…</p>
        ) : view === "month" ? (
          <MonthView
            data={data} y={cursor.y} m={cursor.m} today={today} metric={metric} load={load} version={version}
            selected={selected} onSelect={setSelected}
          />
        ) : (
          <YearView
            data={data} y={cursor.y} today={today} metric={metric}
            onOpen={(m) => {
              setView("month");
              go({ y: cursor.y, m });
            }}
          />
        )}
      </div>
    </Card>
  );
}

function Legend({ text }: { text: string }) {
  return (
    <div className="wcal-lgd">
      <span aria-hidden="true">weniger</span>
      {[1, 2, 3, 4].map((l) => <i key={l} className={`l${l}`} aria-hidden="true" />)}
      <span aria-hidden="true">mehr</span>
      <span className="wcal-lgd-t">{text}</span>
    </div>
  );
}

function MonthView(props: {
  data: WebsiteData; y: number; m: number; today: DateStr; metric: Metric; load: Loader; version: number;
  selected: DateStr | null; onSelect: (d: DateStr | null) => void;
}) {
  const { data, y, m, today, metric, selected } = props;
  const cells = monthGrid(y, m, data.days, today, data.first);
  const sum = monthSummary(cells, metric);
  const prevYm = fromIndex(ymIndex({ y, m }) - 1);
  const prevSum = monthSummary(monthGrid(prevYm.y, prevYm.m, data.days, today, data.first), metric);
  const max = Math.max(0, ...cells.map((c) => (c?.stat ? c.stat[metric] : 0)));
  const title = monthTitle(y, m);
  return (
    <div className="wcal-wrap">
      <div>
        <div className="wcal-g" role="group" aria-label={`${metricName(metric)} im ${title}`}>
          {WEEKDAYS.map((w) => <span key={w} className="wcal-wd" aria-hidden="true">{w}</span>)}
          {cells.map((c, i) => {
            if (!c) return <span key={`l${i}`} aria-hidden="true" />;
            if (!c.stat) {
              return (
                <span key={c.date} className={`wcal-c ${c.future ? "fut" : "off"}`} title={c.future ? undefined : "noch nicht gezählt"} aria-hidden="true">
                  <span className="wcal-d">{c.day}</span><b>{c.future ? "" : "–"}</b>
                </span>
              );
            }
            const v = c.stat[metric];
            return (
              <button
                key={c.date} type="button" aria-pressed={selected === c.date}
                className={`wcal-c l${level(v, max)}${c.date === today ? " now" : ""}`}
                aria-label={`${weekdayLong(c.date)}, ${fmtLong(c.date)}: ${countText(v, metric)}${c.date === today ? " bis jetzt" : ""}`}
                onClick={() => props.onSelect(selected === c.date ? null : c.date)}
              >
                <span className="wcal-d">{c.day}</span><b>{num(v)}</b>
              </button>
            );
          })}
        </div>
        <Legend text="Farbe im Verhältnis zum stärksten Tag des Monats" />
      </div>
      <div>
        {selected ? (
          <DayDetail
            date={selected} data={data} load={props.load} version={props.version} today={today}
            onClose={() => props.onSelect(null)}
          />
        ) : (
          <div className="wcal-sum" role="status">
            {sum.counted === 0 ? (
              <p>Im {title} wurde noch nicht gezählt.</p>
            ) : (
              <>
                <p><b>{countText(sum.sum, metric)}</b> im {title}{sum.counted < daysInMonth(y, m) && <> an {num(sum.counted)} gezählten Tagen</>}.</p>
                <p>
                  Schnitt je Tag: <b>{num1(sum.avg!)}</b>
                  {prevSum.avg != null && <> · {monthTitle(prevYm.y, prevYm.m)}: {num1(prevSum.avg)} <Trend cur={sum.avg} prev={prevSum.avg} /></>}
                </p>
                {sum.best && (
                  <p>Stärkster Tag: {weekdayShort(sum.best.date)} {fmtShort(sum.best.date)} ({countText(sum.best.value, metric)}).</p>
                )}
                <p className="tiny muted">Tipp auf einen Tag für Quellen, Seiten und Anfragen. Der Schnitt je Tag macht einen angefangenen Monat mit vollen Monaten vergleichbar.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DayDetail(props: { date: DateStr; data: WebsiteData; load: Loader; version: number; today: DateStr; onClose: () => void }) {
  const { date, data } = props;
  const { data: day, error } = useWebsite(props.load, date, date, null, props.version);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Am Handy steht das Detail unter dem Kalender: in den Blick holen.
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [date]);
  const s = data.days[date] ?? { v: 0, e: 0, l: 0, k: 0 };
  const week = addDays(date, -7);
  const lastWeek = data.first != null && week >= data.first ? data.days[week] ?? { v: 0, e: 0, l: 0, k: 0 } : null;
  const forms = day ? leadsByForm(day.totals) : null;
  const src = day ? shares(day.totals.source, sourceName, 5) : null;
  const pages = day ? pageRows(day.totals).slice(0, 5) : null;
  return (
    <div className="wday" ref={ref}>
      <div className="wday-h">
        <h3 aria-live="polite">{weekdayLong(date)}, {fmtLong(date)}{date === props.today && " (bis jetzt)"}</h3>
        <button type="button" className="btn sec sm" onClick={props.onClose}>Tag schließen</button>
      </div>
      <div className="ana-stats">
        <Stat label="Besuche" value={num(s.e)} />
        <Stat label="Seitenaufrufe" value={num(s.v)} />
        <Stat label="Anfragen" value={num(s.l)} />
        <Stat label="Kalender geöffnet" value={num(s.k)} />
      </div>
      <p className="wday-l">
        <b>Eine Woche davor ({weekdayShort(week)} {fmtShort(week)})</b>
        {lastWeek ? `${countText(lastWeek.e, "e")}, ${countText(lastWeek.v, "v")}, ${countText(lastWeek.l, "l")}` : "noch nicht gezählt"}
      </p>
      {error ? (
        <p className="form-msg bad" role="alert">{error.message}</p>
      ) : !day ? (
        <p className="tiny muted" role="status">Lade Details…</p>
      ) : (
        <>
          <p className="wday-l">
            <b>Anfragen je Formular</b>
            Termin {num(forms!.termin)} · Leitfaden {num(forms!.leitfaden)} · Finanz-Check {num(forms!["finanz-check"])}
          </p>
          <p className="wday-l">
            <b>Quellen der Besuche</b>
            {src!.rows.length ? src!.rows.map((r) => `${r.label} ${num(r.value)}`).join(" · ") + (src!.rest ? ` · weitere ${num(src!.rest)}` : "") : "keine Besuche von außen"}
          </p>
          <p className="wday-l">
            <b>Meistaufgerufene Seiten</b>
            {pages!.length ? pages!.map((p) => `${p.label} ${num(p.views)}`).join(" · ") : "keine Seitenaufrufe"}
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ana-stat">
      <span className="ana-l">{label}</span>
      <span className="ana-v">{value}</span>
    </div>
  );
}

function YearView({ data, y, today, metric, onOpen }: { data: WebsiteData; y: number; today: DateStr; metric: Metric; onOpen: (m: number) => void }) {
  const months = yearMonths(y, data.days, today, data.first);
  const avgs = months.map((mo) => (mo.stat ? perDay(mo.stat[metric], mo.counted) : null));
  const maxAvg = Math.max(0, ...avgs.map((a) => a ?? 0));
  const counted = months.reduce((s, mo) => s + mo.counted, 0);
  const total = months.reduce((s, mo) => s + (mo.stat ? mo.stat[metric] : 0), 0);
  const bestI = avgs.reduce<number | null>((b, a, i) => (a != null && a > 0 && (b == null || a > avgs[b]!) ? i : b), null);
  const cur = ymOf(today);
  return (
    <>
      <div className="wyear" role="group" aria-label={`${metricName(metric)} je Monat ${y}`}>
        {months.map((mo, i) => {
          const avg = avgs[i];
          if (!mo.stat || avg == null) {
            return (
              <div key={mo.m} className="wyear-t off" aria-hidden="true">
                <span><i className="wyear-n">{mo.short}</i></span><b>–</b><small>{y > cur.y || (y === cur.y && mo.m > cur.m) ? "kommt noch" : "nicht gezählt"}</small>
              </div>
            );
          }
          const v = mo.stat[metric];
          const now = y === cur.y && mo.m === cur.m;
          return (
            <button
              key={mo.m} type="button" className={`wyear-t l${level(avg, maxAvg)}${now ? " now" : ""}`}
              aria-label={`${mo.name} ${y}: ${countText(v, metric)}, Schnitt ${num1(avg)} je Tag${mo.partial ? `, ${num(mo.counted)} gezählte Tage` : ""}. Monat öffnen`}
              onClick={() => onOpen(mo.m)}
            >
              <span><i className="wyear-n">{mo.short}</i>{mo.partial && <em> · {num(mo.counted)} Tage</em>}</span>
              <b>{num(v)}</b>
              <small>Ø {num1(avg)} je Tag</small>
            </button>
          );
        })}
      </div>
      <Legend text="Farbe nach dem Schnitt je Tag, im Verhältnis zum stärksten Monat" />
      <div className="wcal-sum" role="status">
        {counted === 0 ? (
          <p>{y} wurde noch nicht gezählt.</p>
        ) : (
          <p>
            <b>{countText(total, metric)}</b> im Jahr {y} an {num(counted)} gezählten Tagen, Schnitt {num1(total / counted)} je Tag.
            {bestI != null && <> Stärkster Monat nach Schnitt je Tag: {months[bestI].name}.</>}
          </p>
        )}
      </div>
    </>
  );
}

// ---------- Funnels ----------

function FunnelCard({ totals }: { totals: WebsiteData["totals"] }) {
  const funnels = websiteFunnels(totals);
  const [id, setId] = useState<WebsiteFunnel["id"]>("termin");
  const f = funnels.find((x) => x.id === id)!;
  const first = f.steps[0];
  const last = f.steps[f.steps.length - 1];
  const neck = f.bottleneck;
  return (
    <Card title="Funnels" sub="Wie weit Besucher in den drei Strecken kommen" className="mt" id="funnels">
      <div className="cb">
        <div className="ana-top">
          <div className="seg" role="group" aria-label="Funnel">
            {funnels.map((x) => (
              <button key={x.id} type="button" aria-pressed={x.id === id} onClick={() => setId(x.id)}>{x.title}</button>
            ))}
          </div>
        </div>
        <p className="ana-line">
          <b>{countText(last.value, "l")}</b> aus {num(first.value)} Aufrufen der Seite {f.page}
          <span className="ana-vs">{f.sub}. Abschluss: {pct1(last.fromStart)} der Aufrufe.</span>
        </p>
        {first.value === 0 ? (
          <Empty title="Im Zeitraum keine Aufrufe">Sobald die Seite aufgerufen wird, steht hier, auf welcher Stufe Besucher aufhören.</Empty>
        ) : (
          <ol className="fun conv wf" aria-label={`Funnel ${f.title}`}>
            {f.steps.map((st, i) => (
              <li key={st.label} className={i === neck ? "neck" : undefined}>
                <span className="fun-l">{st.label}</span>
                <span className="fun-b" aria-hidden="true">
                  <i style={{ width: `${Math.max(1.5, Math.min(1, st.fromStart ?? 0) * 100)}%`, background: `var(--f${Math.min(5, i + 1)})` }} />
                </span>
                <span className="fun-v">{num(st.value)}</span>
                <small className="fun-s">
                  {i === 0 ? "Start: Aufrufe der Seite" : `${pct(st.fromPrev)} von „${f.steps[i - 1].label}“ · ${pct(st.fromStart)} vom Start`}
                  {i === neck && <span className="pill w">Engpass</span>}
                </small>
              </li>
            ))}
          </ol>
        )}
        {f.after && (
          <p className="ws-after">
            Danach: <b>{num(f.after.value)}</b> × {f.after.label} bei {num(f.after.base)} {f.after.baseLabel}
            {f.after.rate != null ? ` (${pct(f.after.rate)})` : " (–)"}
          </p>
        )}
        <p className="tiny muted" style={{ margin: "10px 0 0" }}>
          {neck != null
            ? `Engpass: ${f.steps[neck - 1].label} → ${f.steps[neck].label}. Hier ist der Anteil am kleinsten (${pct(f.steps[neck].fromPrev)} der Stufe davor). `
            : `Einen Engpass nennt die Seite, sobald vor einer Stufe mindestens ${FUNNEL_MIN} Fälle im Zeitraum liegen. `}
        </p>
        <details className="ana-how">
          <summary className="mini">So wird gezählt</summary>
          <p className="mini muted">
            Jede Stufe zählt, wie oft sie im Zeitraum erreicht wurde. Personen werden dabei nicht verfolgt, die Anteile sind deshalb Summe
            geteilt durch Summe: Wer die Seite zweimal öffnet, zählt zweimal, und ein Formular vom Montag kann zu einem Aufruf vom Sonntag
            gehören. „Formular begonnen“ heißt: das erste Feld wurde ausgefüllt, einmal je Seitenaufruf. „Frage beantwortet“ zählt der
            Finanz-Check je Frage, „Ergebnis gesehen“ ist die fünfte Antwort. „Anfrage gesendet“ zählt der Server erst, wenn das Formular
            angekommen ist.
          </p>
        </details>
      </div>
    </Card>
  );
}

// ---------- Quellen, Kampagnen, Seiten ----------

function ShareTable({ rows, rest, total, head, empty }: { rows: ShareRow[]; rest: number; total: number; head: string; empty: string }) {
  if (!rows.length) return <Empty title="Noch nichts gezählt">{empty}</Empty>;
  return (
    <div className="scroll">
      <table className="ana-tab ws-tab">
        <thead>
          <tr><th>{head}</th><th className="num">Besuche</th><th className="num">Anteil</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}><td>{r.label}</td><td className="num">{num(r.value)}</td><td className="num">{pct(r.share)}</td></tr>
          ))}
          {rest > 0 && <tr><td>Weitere</td><td className="num">{num(rest)}</td><td className="num">{pct(total ? rest / total : null)}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function SourcesCard({ totals }: { totals: WebsiteData["totals"] }) {
  const s = shares(totals.source, sourceName, 8);
  return (
    <Card title="Quellen" sub="Woher die Besuche kamen">
      <div className="cb">
        <ShareTable {...s} head="Quelle" empty="Hier steht, ob Besuche von Google, Instagram, aus Links oder direkt kommen." />
        <p className="ws-note">Aus utm_source im Link, sonst aus der Seite, von der jemand kam. „Direkt oder unbekannt“: eingetippt, aus einem Lesezeichen oder ohne Herkunftsangabe.</p>
      </div>
    </Card>
  );
}

function CampaignsCard({ totals }: { totals: WebsiteData["totals"] }) {
  const rows = campaignRows(totals);
  return (
    <Card title="Kampagnen" sub="Links mit utm-Angaben und was sie bringen">
      <div className="cb">
        {!rows.length ? (
          <Empty title="Noch keine Kampagnen-Links">
            Kampagnen erkennt die Statistik an utm-Angaben im Link, etwa …/termin/?utm_source=instagram&amp;utm_campaign=herbst.
          </Empty>
        ) : (
          <div className="scroll">
            <table className="ana-tab ws-tab">
              <thead>
                <tr><th>Quelle</th><th>Kampagne</th><th className="num">Besuche</th><th className="num">Anfragen</th><th className="num">Quote</th></tr>
              </thead>
              <tbody>
                {rows.slice(0, 12).map((r) => (
                  <tr key={r.key}>
                    <td>{r.source}</td><td>{r.campaign}</td><td className="num">{num(r.visits)}</td><td className="num">{num(r.leads)}</td><td className="num">{pct1(r.quote)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="ws-note">
          Kampagne: utm_campaign, sonst utm_medium. Eine Anfrage zählt für die Kampagne, wenn das Formular auf einer Seite gesendet wurde,
          deren Adresse den Kampagnen-Link trägt. Quote: Anfragen geteilt durch Besuche über diesen Link. Wiedererkannt wird niemand.
        </p>
      </div>
    </Card>
  );
}

function PagesCard({ totals }: { totals: WebsiteData["totals"] }) {
  const rows = pageRows(totals);
  const shown = rows.slice(0, 10);
  const rest = rows.slice(10);
  return (
    <Card title="Seiten" sub="Aufrufe und wo Besuche beginnen">
      <div className="cb">
        {!rows.length ? (
          <Empty title="Noch keine Seitenaufrufe">Sobald jemand die Website öffnet, steht hier, welche Seiten gelesen werden.</Empty>
        ) : (
          <div className="scroll">
            <table className="ana-tab ws-tab">
              <thead>
                <tr><th>Seite</th><th className="num">Aufrufe</th><th className="num">Einstiege</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.path}>
                    <td>{r.label}{r.label !== r.path && <small>{r.path}</small>}</td>
                    <td className="num">{num(r.views)}</td>
                    <td className="num">{num(r.entries)}</td>
                  </tr>
                ))}
                {rest.length > 0 && (
                  <tr>
                    <td>Weitere {num(rest.length)} Seiten</td>
                    <td className="num">{num(rest.reduce((s, r) => s + r.views, 0))}</td>
                    <td className="num">{num(rest.reduce((s, r) => s + r.entries, 0))}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="ws-note">Einstiege: Besuche, die auf dieser Seite begonnen haben.</p>
      </div>
    </Card>
  );
}

function Bars({ title, data }: { title: string; data: ReturnType<typeof shares> }) {
  return (
    <>
      <h3 className="ws-sub">{title}</h3>
      {!data.rows.length ? (
        <p className="tiny muted">Noch nichts gezählt.</p>
      ) : (
        <ul className="ws-bars" aria-label={title}>
          {data.rows.map((r) => (
            <li key={r.key}>
              <span className="ws-bl">{r.label}</span>
              <span className="ws-bb" aria-hidden="true"><i style={{ width: `${(r.share ?? 0) * 100}%` }} /></span>
              <span className="ws-bv">{pct(r.share)}<small>{num(r.value)}</small></span>
            </li>
          ))}
          {data.rest > 0 && (
            <li>
              <span className="ws-bl">Weitere</span>
              <span className="ws-bb" aria-hidden="true"><i style={{ width: `${(data.rest / data.total) * 100}%` }} /></span>
              <span className="ws-bv">{pct(data.rest / data.total)}<small>{num(data.rest)}</small></span>
            </li>
          )}
        </ul>
      )}
    </>
  );
}

function AudienceCard({ totals }: { totals: WebsiteData["totals"] }) {
  return (
    <Card title="Geräte und Länder" sub="Anteil an den Besuchen">
      <div className="cb">
        <Bars title="Geräte" data={shares(totals.device, deviceName, 3)} />
        <Bars title="Länder" data={shares(totals.country, countryName, 5)} />
      </div>
    </Card>
  );
}

function ClicksCard({ totals }: { totals: WebsiteData["totals"] }) {
  return (
    <Card title="Weitere Klicks" sub="Kontakt außerhalb der Formulare">
      <ul className="simple">
        {clickRows(totals).map((c) => (
          <li key={c.key}><span>{c.label}</span><small>{num(c.value)}</small></li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- Erklärung und Einrichtung ----------

function HowCard() {
  return (
    <Card title="So wird gezählt" sub="Ohne Cookies und ohne personenbezogene Daten" className="mt" id="so-wird-gezaehlt">
      <div className="cb ws-how">
        <p>
          Die Website zählt auf dem Server mit, ohne Cookies, ohne Kennungen und ohne IP-Adressen zu speichern. Gespeichert werden nur
          Tagessummen: Tag, was gezählt wurde, Anzahl. Einzelne Personen lassen sich daraus nicht erkennen oder verfolgen.
        </p>
        <dl className="ws-dl">
          <div><dt>Besuch</dt><dd>Seitenaufruf von außerhalb der Website (Suchmaschine, Link, App oder eingetippt), ohne Neuladen.</dd></div>
          <div><dt>Seitenaufruf</dt><dd>Jede geladene Seite. Bots und Vorabrufe des Browsers zählen nicht.</dd></div>
          <div><dt>Anfrage</dt><dd>Ein Formular, das beim Server angekommen ist (Termin, Leitfaden, Finanz-Check).</dd></div>
          <div><dt>Tage</dt><dd>Nach deutscher Zeit. Der heutige Tag zählt bis jetzt.</dd></div>
        </dl>
        <p>
          Eigene Aufrufe schließt du aus, indem du auf jedem deiner Geräte einmal die Seite /statistik/ deiner Website öffnest und
          „Diesen Browser nicht mehr zählen“ wählst. Das setzt ein Cookie nur auf diesem Gerät, nur für diesen Zweck.
        </p>
        {SITE_URL && <a className="btn sec sm" href={`${SITE_URL}/statistik/`} target="_blank" rel="noopener">Statistik-Seite der Website öffnen</a>}
      </div>
    </Card>
  );
}

function SetupCard({ message, onDemo }: { message: string; onDemo?: () => void }) {
  const stats = /STATS|Website-Statistik/.test(message);
  return (
    <Card title="Website-Statistik einrichten" sub={stats ? "Die Datenbank für die Zählung fehlt noch." : "Der Server ist noch nicht bereit."}>
      <div className="cb">
        <p className="form-msg bad" role="alert">{message}</p>
        {stats && (
          <ol className="ws-steps">
            <li>Datenbank in der EU anlegen: <code>npx wrangler d1 create website-statistik --jurisdiction eu</code></li>
            <li>Die ausgegebene <code>database_id</code> in beiden <code>wrangler.jsonc</code> (Website und Cockpit) im Block <code>d1_databases</code> eintragen und den Block einkommentieren.</li>
            <li>Beide Worker neu veröffentlichen. Ab dem ersten Aufruf der Website stehen hier Zahlen.</li>
          </ol>
        )}
        <p className="tiny muted">Ausführlich: VEROEFFENTLICHUNG.md, Abschnitt „Website-Statistik“.</p>
        {onDemo && WebsiteDemoButton && <WebsiteDemoButton onClick={onDemo} />}
      </div>
    </Card>
  );
}

// ---------- Seite ----------

function WebsiteView({ load, onDemo }: { load: Loader; onDemo?: () => void }) {
  const today = useToday();
  const [cached] = useState(() => cachedLoader(load));
  const [version, setVersion] = useState(0);
  const [span, setSpan] = useState<SpanId>("30");
  const period = today ? periodFor(span, today) : null;
  const { data, error, loading } = useWebsite(cached, period?.from ?? null, period?.to ?? null, period?.since ?? null, version, true);
  const refresh = useCallback(() => {
    cached.clear();
    setVersion((v) => v + 1);
  }, [cached]);

  if (!today || !period) return <Skeleton label="Lade Website-Statistik…" />;
  if (error?.status === 503) return <SetupCard message={error.message} onDemo={onDemo} />;
  return (
    <>
      <div className="ws-bar">
        <div className="seg" role="group" aria-label="Zeitraum">
          {SPANS.map((sp) => (
            <button key={sp.v} type="button" aria-pressed={span === sp.v} onClick={() => setSpan(sp.v)}>{sp.name}</button>
          ))}
        </div>
        <span className="ws-range">{rangeText(period.from, period.to)}</span>
        <button type="button" className="btn sec sm" onClick={refresh} disabled={loading}>Aktualisieren</button>
      </div>
      {error ? (
        <Card title="Website-Statistik">
          <div className="cb">
            <p className="form-msg bad" role="alert">{error.message}</p>
            <button type="button" className="btn sec sm" style={{ marginTop: 10 }} onClick={refresh}>Erneut versuchen</button>
          </div>
        </Card>
      ) : !data ? (
        <Skeleton label="Lade Website-Statistik…" rows={2} />
      ) : data.first == null ? (
        <Card title="Noch keine Besuche gezählt" sub="Die Datenbank ist verbunden.">
          <div className="cb">
            <p style={{ marginTop: 0 }}>
              Sobald jemand die Website aufruft, erscheinen hier die ersten Zahlen, meist nach wenigen Sekunden. Dann siehst du Besuche,
              Funnels, Quellen und den Kalender.
            </p>
          </div>
        </Card>
      ) : (
        <div className={loading ? "ws-busy" : undefined} aria-busy={loading || undefined}>
          <Kpis data={data} />
          <TrendCard data={data} today={today} />
          <CalendarCard load={cached} today={today} first={data.first} version={version} />
          <FunnelCard totals={data.totals} />
          <div className="ws-pair">
            <SourcesCard totals={data.totals} />
            <CampaignsCard totals={data.totals} />
          </div>
          <div className="ws-pair">
            <PagesCard totals={data.totals} />
            <div className="ws-col">
              <AudienceCard totals={data.totals} />
              <ClicksCard totals={data.totals} />
            </div>
          </div>
        </div>
      )}
      <HowCard />
    </>
  );
}

export default function WebsitePage() {
  const session = useSession();
  const [demo, setDemo] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!session) return;
    refreshMe().catch(() => undefined).finally(() => setChecked(true));
    // Nur beim Öffnen prüfen; refreshMe aktualisiert die Sitzung selbst.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showDemo = websiteDemo && WebsiteDemoButton ? () => setDemo(true) : undefined;
  if (demo && websiteDemo) {
    return (
      <>
        {WebsiteDemoBanner && <WebsiteDemoBanner onClose={() => setDemo(false)} />}
        <WebsiteView key="demo" load={websiteDemo} />
      </>
    );
  }
  const demoButton = showDemo && WebsiteDemoButton ? <WebsiteDemoButton onClick={showDemo} /> : null;
  if (!ACCOUNTS_ENABLED) {
    return (
      <Card title="Website-Statistik braucht den Server" sub="In dieser Fassung gibt es noch keine Konten.">
        <div className="cb">
          <p style={{ marginTop: 0 }}>
            Besuche, Funnels, Quellen, Kampagnen und den Kalender liest das Cockpit vom Worker. Er zeigt sie nur Admins und prüft das bei jeder
            Anfrage selbst. Gezählt wird auf der Website ohne Cookies und ohne personenbezogene Daten.
          </p>
          <p className="tiny muted">Einrichtung: VEROEFFENTLICHUNG.md, Abschnitt 3 (Konten, erster Admin) und Abschnitt „Website-Statistik“.</p>
          {demoButton}
        </div>
      </Card>
    );
  }
  if (!session) {
    return (
      <Empty title="Bitte anmelden">
        <Link className="btn sm" href="/cockpit/konto">Zur Anmeldung</Link>
        {demoButton}
      </Empty>
    );
  }
  if (!session.admin) {
    return (
      <Empty title={checked ? "Kein Zugriff" : "Prüfe Berechtigung…"}>
        {checked ? "Die Website-Statistik sehen nur Admins. Die Prüfung erfolgt auf dem Server." : "Einen Moment."}
        {checked && demoButton}
      </Empty>
    );
  }
  return <WebsiteView key="live" load={websiteStats} onDemo={showDemo} />;
}
