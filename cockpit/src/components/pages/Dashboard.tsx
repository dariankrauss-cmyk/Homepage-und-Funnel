"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { AREAS, CATEGORIES, CATEGORY_ORDER } from "@/lib/domain/catalog";
import { dueFollowUps, overdueFollowUps } from "@/lib/domain/contacts";
import { fmtLong, fmtShort, monthKey, parseDate, type DateStr } from "@/lib/domain/dates";
import { eur, num, pct } from "@/lib/domain/format";
import { insights } from "@/lib/domain/insights";
import { awards, level, milestones, weeklyChallenge } from "@/lib/domain/achievements";
import { briefing } from "@/lib/domain/briefing";
import { compare, forecastMonth, negativeTrends, records, scores, type Comparison, type Score } from "@/lib/domain/intelligence";
import {
  best, countOf, dayDone, dayGoalCount, dayPerf, heatLevel, isRest, perfOver, shownDayPerf, streak,
  sumActivity, sumOutcome, type Ledger,
} from "@/lib/domain/performance";
import { monthDates, prevDates, spanDates } from "@/lib/domain/periods";
import { outputPerf } from "@/lib/domain/quotas";
import { currentTaskList, targetOf, tasksOn } from "@/lib/domain/tasks";
import { TILES, tileSpans, type KpiId, type TileId } from "@/lib/dashboard/tiles";
import { PLANS } from "@/lib/plans/config";
import { getUpgradePlan, hasFeature } from "@/lib/plans/entitlements";
import { useAccess } from "@/lib/plans/client";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import type { StoreSnapshot } from "@/lib/store/local";
import { usePrefs } from "@/lib/store/prefs";
import { selectDay } from "@/lib/store/selected-day";
import { LineChart, MonthCalendar, Radar, Ring, RingWithValue, TargetBars, YearHeatmap } from "../charts";
import { SpanPicker, useSpan } from "../SpanPicker";
import { Card, CountText, Empty, Kpi, Modal, ProgressRow, Trend } from "../ui";
import { DashboardCustomizer } from "../settings/sections";
import { Onboarding } from "../Onboarding";
import { LOCK_ICON } from "../plan/Gate";
import { Skeleton } from "../Skeleton";

export default function Dashboard() {
  const s = useStore();
  const today = useToday();
  const router = useRouter();
  if (!s || !today) return <Skeleton label="Lade deine Daten…" />;
  return <DashboardView s={s} today={today} openDay={(d) => {
    selectDay(d === today ? null : d);
    router.push("/cockpit/tag");
  }} />;
}

function DashboardView({ s, today, openDay }: { s: StoreSnapshot; today: DateStr; openDay: (d: DateStr) => void }) {
  const span = useSpan(today);
  const p = usePrefs();
  const access = useAccess();
  const [customize, setCustomize] = useState(false);
  const L = ledgerOf(s);
  const hidden = new Set<KpiId>(p.hiddenKpis);
  const allowed = (id: TileId) => !access || hasFeature(access.ent, TILES[id].feature);
  const visible = p.tiles.filter((t) => !t.hidden && allowed(t.id) && (t.id !== "achievements" || p.achievements));
  const locked = p.tiles.filter((t) => !t.hidden && !allowed(t.id)).map((t) => t.id);
  const spans = tileSpans(visible.map((t) => t.id));
  const ctx: Ctx = { s, L, today, span, hidden, openDay };

  return (
    <>
      <Onboarding />
      <div className="dash-bar">
        <SpanPicker today={today} />
        <button type="button" className="btn sec sm dash-cust" onClick={() => setCustomize(true)}>
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h7M12 4h2M2 12h2M7 12h7M9.5 2v4M4.5 10v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" /></svg>
          Anpassen
        </button>
      </div>
      <div className="tiles">
        {visible.map((t, i) => (
          <div key={t.id} className="slot" data-span={spans[i]} data-tile={t.id}>
            <Tile id={t.id} ctx={ctx} />
          </div>
        ))}
      </div>
      {locked.length > 0 && access && (
        <p className="upsell-line">
          {LOCK_ICON} {locked.map((id) => TILES[id].name).join(", ")}
          {" "}{locked.length === 1 ? "ist" : "sind"} in {[...new Set(locked.map((id) => getUpgradePlan(TILES[id].feature)).filter(Boolean))].map((pl) => PLANS[pl!].name).join(" und ")} enthalten.
          {" "}<Link href="/cockpit/tarif">Tarife ansehen</Link>
        </p>
      )}
      {customize && (
        <Modal title="Dashboard anpassen" onClose={() => setCustomize(false)} size="wide">
          <div className="cb"><DashboardCustomizer /></div>
        </Modal>
      )}
    </>
  );
}

interface Ctx {
  s: StoreSnapshot;
  L: Ledger;
  today: DateStr;
  span: ReturnType<typeof useSpan>;
  hidden: Set<KpiId>;
  openDay: (d: DateStr) => void;
}

function Tile({ id, ctx }: { id: TileId; ctx: Ctx }) {
  switch (id) {
    case "briefing": return <BriefingTile ctx={ctx} />;
    case "kpis": return <PerfKpis ctx={ctx} />;
    case "scores": return <ScoresTile ctx={ctx} />;
    case "activity": return <ActivityKpis ctx={ctx} />;
    case "results": return <ResultKpis ctx={ctx} />;
    case "insights": return <InsightsTile ctx={ctx} />;
    case "followups": return <FollowUpTile ctx={ctx} />;
    case "forecast": return <ForecastTile ctx={ctx} />;
    case "records": return <RecordsTile ctx={ctx} />;
    case "today": return <TodayTile ctx={ctx} />;
    case "trend": return <TrendTile ctx={ctx} />;
    case "targets": return <TargetsTile ctx={ctx} />;
    case "radar": return <RadarTile ctx={ctx} />;
    case "heatmap": return <HeatTile ctx={ctx} />;
    case "achievements": return <AchievementsTile ctx={ctx} />;
  }
}

function KpiRow({ children }: { children: ReactNode[] }) {
  const items = children.filter(Boolean);
  if (!items.length) return null;
  return <div className="kpis tile">{items}</div>;
}

function PerfKpis({ ctx }: { ctx: Ctx }) {
  const { L, today, hidden } = ctx;
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const wk = spanDates("week", today);
  const mNow = monthDates(y, m);
  const pm = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
  const dP = shownDayPerf(L, today, today);
  const restToday = isRest(L.days, today);
  const wP = perfOver(L, wk, today);
  const wPp = perfOver(L, prevDates(wk), today);
  const mP = perfOver(L, mNow, today);
  const mPp = perfOver(L, monthDates(pm.y, pm.m), today);
  const done = dayDone(L, today);
  const total = dayGoalCount(L, today);
  const b = best(L, today);
  const st = streak(L, today);
  return (
    <KpiRow>
      {!hidden.has("perf-day") && (
        <Kpi
          key="d" hero label="Tagesperformance" value={pct(dP)}
          sub={restToday ? "Ruhetag" : total ? `${done} von ${total} Zielen erreicht` : "Keine Ziele für heute"}
          progress={dP ?? 0} progressClass={dP != null && dP >= 1 ? "good" : ""}
        />
      )}
      {!hidden.has("perf-week") && <Kpi key="w" label="Woche" value={pct(wP?.pct)} sub="gegen Vorwoche" trend={<Trend cur={wP?.pct} prev={wPp?.pct} />} progress={wP?.pct ?? 0} />}
      {!hidden.has("perf-month") && <Kpi key="m" label="Monat" value={pct(mP?.pct)} sub="gegen Vormonat" trend={<Trend cur={mP?.pct} prev={mPp?.pct} />} progress={mP?.pct ?? 0} />}
      {!hidden.has("streak") && <Kpi key="s" label="Erfolgsserie" value={String(st)} unit={st === 1 ? "Tag" : "Tage"} sub={st ? "ab 80 % Tagesziel" : "noch keine Serie"} />}
      {!hidden.has("best") && <Kpi key="b" label="Bestleistung" value={pct(b?.pct)} sub={b ? fmtShort(b.date) : "noch keine"} />}
    </KpiRow>
  );
}

function ActivityKpis({ ctx }: { ctx: Ctx }) {
  const { L, span, hidden } = ctx;
  const act = sumActivity(L.days, span.dates);
  const cur = sumActivity(L.days, span.cmp.cur);
  const prev = sumActivity(L.days, span.cmp.prev);
  const k = (id: "online" | "offline" | "ttv" | "calls", label: string) =>
    hidden.has(id) ? null : <Kpi key={id} area="inp" label={label} value={num(act[id])} sub={span.vs.short} trend={<Trend cur={cur[id]} prev={prev[id]} />} />;
  return <KpiRow>{[k("online", "Online-Akquise"), k("offline", "Offline-Akquise"), k("ttv", "TTV"), k("calls", "Calls")]}</KpiRow>;
}

function ResultKpis({ ctx }: { ctx: Ctx }) {
  const { L, span, hidden, today, s } = ctx;
  const out = sumOutcome(L.days, span.dates);
  const cur = sumOutcome(L.days, span.cmp.cur);
  const prev = sumOutcome(L.days, span.cmp.prev);
  const contacts = s.state.data.contacts;
  const due = dueFollowUps(contacts, today).length;
  const overdue = overdueFollowUps(contacts, today).length;
  return (
    <>
      <KpiRow>
        {[
          !hidden.has("appointments") && <Kpi key="a" area="out" label="Vereinbarte Termine" value={num(out.appointments)} sub={span.vs.short} trend={<Trend cur={cur.appointments} prev={prev.appointments} />} />,
          !hidden.has("clients") && <Kpi key="c" area="out" label="Gewonnene Mandanten" value={num(out.clients)} sub={span.vs.short} trend={<Trend cur={cur.clients} prev={prev.clients} />} />,
          !hidden.has("partners") && <Kpi key="p" area="out" label="Gewonnene Vertriebspartner" value={num(out.partners)} sub={span.vs.short} trend={<Trend cur={cur.partners} prev={prev.partners} />} />,
          !hidden.has("revenue") && <Kpi key="r" area="out" label="Umsatz" value={eur(out.revenue)} sub={span.vs.short} trend={<Trend cur={cur.revenue} prev={prev.revenue} />} />,
          !hidden.has("followups") && <Kpi key="f" label="Follow-ups" value={String(due)} sub={overdue ? `${overdue} davon überfällig` : "nichts überfällig"} />,
        ]}
      </KpiRow>
      <div className="mini muted tile legend-io">
        <span><span className="ad inp" style={{ marginRight: 5 }} />Input · was du tust</span>
        <span><span className="ad out" style={{ marginRight: 5 }} />Output · was dabei herauskommt</span>
      </div>
    </>
  );
}

function BriefingTile({ ctx }: { ctx: Ctx }) {
  const { L, s, today } = ctx;
  const b = useMemo(() => briefing(L, s.state.data.contacts, s.state.data.goals, today), [L, s, today]);
  return (
    <Card title="Tagesbriefing" sub={fmtLong(today)} className="tile brief" extra={<Link className="btn sec sm" href="/cockpit/berichte">Ganzes Briefing</Link>}>
      <div className="brief-g">
        <div>
          <h3 className="brief-h">Deine drei Prioritäten</h3>
          {b.priorities.length ? (
            <ol className="prio">
              {b.priorities.map((x) => (
                <li key={x.id}>
                  <Link href={x.href}><b>{x.title}</b><span>{x.why}</span></Link>
                </li>
              ))}
            </ol>
          ) : <p className="tiny muted">Heute ist alles erledigt. Gute Arbeit.</p>}
        </div>
        <div className="brief-side">
          <div className="brief-stat">
            <span>Heute</span><b><CountText value={pct(b.perfToday)} /></b>
          </div>
          <div className="brief-stat">
            <span>Woche</span><b>{pct(b.perfWeek)}</b>
          </div>
          <div className="brief-stat">
            <span>Score</span><b>{b.scores.performance.value ?? "–"}</b>
          </div>
          <div className="brief-stat">
            <span>Fällig</span><b>{num(b.followUps.length)}</b>
          </div>
        </div>
      </div>
      {b.recommendations[0] && <p className="brief-rec"><span aria-hidden="true">→</span> {b.recommendations[0]}</p>}
    </Card>
  );
}

function ScoreGauge({ label, sc, main }: { label: string; sc: Score; main?: boolean }) {
  const v = sc.value;
  return (
    <div className={`score${main ? " main" : ""}`} title={v == null ? sc.why : sc.def}>
      <div className="score-r">
        <Ring p={v == null ? null : v / 100} size={main ? 92 : 58} stroke={main ? 9 : 6} color={main ? "var(--gold)" : "var(--teal)"} />
        <b><CountText value={v == null ? "–" : String(v)} /></b>
      </div>
      <span>{label}</span>
    </div>
  );
}

function ScoresTile({ ctx }: { ctx: Ctx }) {
  const { L, s, today } = ctx;
  const sc = useMemo(() => scores(L, s.state.data.goals, today), [L, s, today]);
  const [open, setOpen] = useState(false);
  return (
    <Card
      title="Scores" sub={`Letzte 28 Tage · ${sc.performance.days} Tage gezählt`} className="tile"
      extra={<button type="button" className="btn sec sm" onClick={() => setOpen(true)}>So wird gerechnet</button>}
    >
      <div className="scores">
        <ScoreGauge label="Performance" sc={sc.performance} main />
        <ScoreGauge label="Business" sc={sc.business} />
        <ScoreGauge label="Personal" sc={sc.personal} />
        <ScoreGauge label="Disziplin" sc={sc.discipline} />
        <ScoreGauge label="Konsistenz" sc={sc.consistency} />
      </div>
      {sc.performance.value == null && <p className="tiny muted" style={{ padding: "0 16px 14px", margin: 0 }}>{sc.performance.why}</p>}
      {open && (
        <Modal title="So entstehen deine Scores" onClose={() => setOpen(false)} size="narrow">
          <div className="cb explain">
            {([["Performance-Score", sc.performance], ["Business-Score", sc.business], ["Personal-Score", sc.personal], ["Disziplin-Index", sc.discipline], ["Konsistenz-Index", sc.consistency]] as [string, Score][]).map(([name, x]) => (
              <div key={name} className="explain-r">
                <b>{name}: {x.value ?? "–"}</b>
                <p>{x.value == null ? x.why : x.def}</p>
                {x.parts && x.value != null && (
                  <ul>
                    {x.parts.map((pt) => <li key={pt.label}>{pt.label}: {pt.value == null ? "–" : `${Math.round(pt.value * 100)}`} · Gewicht {Math.round(pt.weight * 100)} %</li>)}
                  </ul>
                )}
              </div>
            ))}
            <p className="tiny muted">Gezählt werden die letzten 28 Tage ohne Ruhetage, künftige Tage und Tage vor deinem ersten Eintrag.</p>
          </div>
        </Modal>
      )}
    </Card>
  );
}

function InsightsTile({ ctx }: { ctx: Ctx }) {
  const ins = insights(ctx.L, ctx.s.state.data.contacts, ctx.today);
  return (
    <Card title="Was jetzt zählt" sub="Abgeleitet aus deinen Eingaben, nicht aus Vermutungen." className="tile">
      {!ins.length ? (
        <Empty title="Nichts zu melden">Sobald genug Daten da sind, stehen hier konkrete Hinweise.</Empty>
      ) : (
        ins.map((i) => (
          <div key={i.text} className={`ins ${i.kind}`}>
            <div className="ii" aria-hidden="true">{i.kind === "ok" ? "✓" : i.kind === "warn" ? "!" : "→"}</div>
            <div className="it">{i.text}</div>
          </div>
        ))
      )}
    </Card>
  );
}

function FollowUpTile({ ctx }: { ctx: Ctx }) {
  const due = dueFollowUps(ctx.s.state.data.contacts, ctx.today);
  return (
    <Card title="Wiedervorlagen" sub={due.length ? `${num(due.length)} fällig` : "Nichts fällig"} className="tile" extra={<Link className="btn sec sm" href="/cockpit/npl">Zur Namensliste</Link>}>
      {due.length ? (
        <ul className="fu-list">
          {due.slice(0, 6).map((c) => (
            <li key={c.id}>
              <Link href={`/cockpit/npl?c=${encodeURIComponent(c.id)}`}>
                <b>{c.name}</b>
                <span>{c.nextStep || "Nächster Schritt offen"}</span>
              </Link>
              <span className={`pill ${c.followUp < ctx.today ? "c" : "w"}`}>{c.followUp < ctx.today ? `seit ${fmtShort(c.followUp)}` : "heute"}</span>
            </li>
          ))}
        </ul>
      ) : <Empty title="Alles erledigt">Neue Wiedervorlagen setzt du in der Namensliste.</Empty>}
    </Card>
  );
}

function ForecastTile({ ctx }: { ctx: Ctx }) {
  const f = forecastMonth(ctx.L, ctx.s.state.data.goals, ctx.today);
  return (
    <Card title="Zielprognose" sub="Monatsziele beim jetzigen Tempo" className="tile" extra={<Link className="btn sec sm" href="/cockpit/ziele">Ziele</Link>}>
      {!f.length ? (
        <Empty title="Noch keine Monatsziele">Setze unter Ziele, was du diesen Monat erreichen willst. Dann steht hier, ob du auf Kurs bist.</Empty>
      ) : (
        <div className="cb fc">
          {f.map((x) => {
            const fmt = x.key === "revenue" ? eur : num;
            return (
              <div key={x.key} className="fc-r" title={x.def}>
                <div className="fc-h">
                  <b>{x.label}</b>
                  <span className={`pill ${x.onTrack ? "g" : "w"}`}>{x.onTrack ? "auf Kurs" : "hinter Plan"}</span>
                </div>
                <div className="fc-bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, (x.actual / x.goal) * 100)}%` }} />
                  <em style={{ left: `${Math.min(100, (x.projected / x.goal) * 100)}%` }} />
                </div>
                <div className="tiny muted">
                  {fmt(x.actual)} von {fmt(x.goal)} · Hochrechnung {fmt(Math.round(x.projected))}
                  {x.onTrack
                    ? x.reachDate ? ` · erreicht ca. ${fmtShort(x.reachDate)}` : ""
                    : ` · nötig ${fmt(Math.ceil(x.perDayNeeded * 10) / 10)} pro Tag`}
                </div>
              </div>
            );
          })}
          <p className="tiny muted" style={{ margin: 0 }}>Hochrechnung: bisheriges Ergebnis geteilt durch die vergangenen Tage, mal Tage im Monat.</p>
        </div>
      )}
    </Card>
  );
}

function CmpTable({ title, rows }: { title: string; rows: Comparison[] }) {
  const f = (r: Comparison, v: number) => (r.format === "eur" ? eur(v) : r.format === "pct" ? pct(v) : num(v));
  return (
    <div>
      <h3 className="brief-h">{title}</h3>
      <dl className="cmp">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>
              <b>{f(r, r.cur)}</b>
              <span className="muted"> statt {f(r, r.prev)}</span>
              {r.change != null && <span className={`trend ${Math.abs(r.change) < 0.005 ? "fl" : r.change > 0 ? "up" : "dn"}`}> {r.change > 0 ? "▲" : r.change < 0 ? "▼" : "→"} {num(Math.abs(Math.round(r.change * 100)))} %</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RecordsTile({ ctx }: { ctx: Ctx }) {
  const { L, today } = ctx;
  const rec = useMemo(() => records(L, today), [L, today]);
  const w = compare(L, "week", today);
  const m = compare(L, "month", today);
  const tr = negativeTrends(L, today);
  return (
    <Card title="Rekorde und Vergleiche" sub="Bestwerte, Vergleich auf gleichem Stand, erkannte Rückgänge" className="tile">
      <div className="cb rec-g">
        <div>
          <h3 className="brief-h">Persönliche Rekorde</h3>
          {rec.length ? (
            <ul className="rec">
              {rec.map((r) => <li key={r.id}><span>{r.label}</span><b>{r.value}</b><small>{r.when}</small></li>)}
            </ul>
          ) : <p className="tiny muted">Noch keine Rekorde. Sie entstehen mit deinen ersten Einträgen.</p>}
        </div>
        <CmpTable title="Diese Woche" rows={w.rows.slice(0, 4)} />
        <CmpTable title="Dieser Monat" rows={m.rows.slice(0, 4)} />
      </div>
      {tr.length > 0 && (
        <div className="trend-alerts">
          {tr.map((t) => <div key={t.id} className="ins warn"><div className="ii" aria-hidden="true">!</div><div className="it">{t.text}</div></div>)}
        </div>
      )}
    </Card>
  );
}

function TodayTile({ ctx }: { ctx: Ctx }) {
  const { L, today, s } = ctx;
  const now = parseDate(today);
  const mNow = monthDates(now.getFullYear(), now.getMonth());
  const goal = s.state.data.goals[monthKey(now.getFullYear(), now.getMonth())];
  const dP = shownDayPerf(L, today, today);
  const restToday = isRest(L.days, today);
  const done = dayDone(L, today);
  const total = dayGoalCount(L, today);
  return (
    <Card title="Tageszielerreichung" sub={fmtLong(today)} className="tile">
      <div className="cb">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "6px 0" }}>
          <RingWithValue p={dP} size={148} stroke={13} sub={dP == null ? undefined : `${done}/${total}`} />
          <div className="tiny muted">{restToday ? "Ruhetag – zählt nicht in die Quote" : total ? `${done} von ${total} Zielen` : "Keine Ziele für heute"}</div>
        </div>
        <div style={{ marginTop: 6 }}>
          <AreaRow label={`Input · ${AREAS.input.desc}`} value={restToday ? null : dayPerf(L, today, (t) => t.area === "input")} />
          <AreaRow label={`Personal · ${AREAS.personal.desc}`} value={restToday ? null : dayPerf(L, today, (t) => t.area === "personal")} />
          <AreaRow label="Output · Monatsziele" value={outputPerf(L.days, mNow, goal)} gold />
        </div>
      </div>
    </Card>
  );
}

function TrendTile({ ctx }: { ctx: Ctx }) {
  const { L, today, span } = ctx;
  return (
    <Card title="Performance-Entwicklung" sub={span.label} className="tile">
      <div className="cb">
        <LineChart label="Performance-Entwicklung" max={1} area points={span.dates.map((d) => ({ k: fmtShort(d), v: shownDayPerf(L, d, today) }))} />
      </div>
    </Card>
  );
}

function TargetsTile({ ctx }: { ctx: Ctx }) {
  return (
    <Card title="Soll-Ist im Zeitraum" sub="Summe deiner Aktivitäten gegen die Summe der Tagesziele" className="tile">
      <div className="cb"><TargetBars rows={targetRows(ctx.L, ctx.span.dates, ctx.today)} /></div>
    </Card>
  );
}

function RadarTile({ ctx }: { ctx: Ctx }) {
  const { L, today, span, s } = ctx;
  const now = parseDate(today);
  const goal = s.state.data.goals[monthKey(now.getFullYear(), now.getMonth())];
  return (
    <Card title="Leistungsbereiche" sub={`Bis heute, ${span.vs.long}`} className="tile">
      <div className="cb">
        <Radar
          axes={[...CATEGORY_ORDER.map((k) => CATEGORIES[k].name), "Output"]}
          series={[
            { label: "Vorzeitraum", vals: areaValues(L, span.cmp.prev, today, outputPerf(L.days, span.cmp.prev, goal)), color: "var(--faint)", fill: 0.05, dash: "4 4" },
            { label: "Zeitraum", vals: areaValues(L, span.cmp.cur, today, outputPerf(L.days, span.cmp.cur, goal)), color: "var(--s2)", fill: 0.18 },
          ]}
        />
      </div>
      <div className="lgd">
        <span><i style={{ background: "var(--s2)" }} />Zeitraum</span>
        <span><i style={{ background: "var(--faint)" }} />Vorzeitraum</span>
      </div>
    </Card>
  );
}

function HeatTile({ ctx }: { ctx: Ctx }) {
  const { L, today, openDay } = ctx;
  const y = parseDate(today).getFullYear();
  const heatCell = (d: DateStr) => {
    const rest = isRest(L.days, d);
    const p = shownDayPerf(L, d, today);
    return {
      level: heatLevel(p), rest,
      text: rest ? "Ruhetag" : p == null ? "keine Daten" : `${pct(p)} · ${dayDone(L, d)}/${dayGoalCount(L, d)}`,
    };
  };
  return (
    <Card title={`Disziplin ${y}`} sub="Ein Feld je Tag. Auswählen öffnet den Tag." className="tile">
      <div className="cb">
        <div className="yhm">
          <YearHeatmap year={y} today={today} cell={heatCell} onPick={openDay} />
        </div>
        <MonthCalendar today={today} cell={heatCell} onPick={openDay} />
      </div>
    </Card>
  );
}

function AchievementsTile({ ctx }: { ctx: Ctx }) {
  const { L, today, s } = ctx;
  const lv = level(L, today);
  const ch = weeklyChallenge(L, today);
  const ms = milestones(L, s.state.data.contacts, today);
  const aw = awards(L, today);
  const next = ms.filter((m) => !m.done).slice(0, 3);
  const doneCount = ms.filter((m) => m.done).length;
  return (
    <Card title="Erfolge" sub={`${doneCount} von ${ms.length} Meilensteinen`} className="tile">
      <div className="cb ach">
        <div className="ach-lv" title={lv.def}>
          <span className="ach-k">Stufe {lv.index + 1}</span>
          <b>{lv.name}</b>
          <div className="bar2" aria-hidden="true"><i className="gold" style={{ width: `${Math.round(lv.progress * 100)}%` }} /></div>
          <small className="muted">{lv.next ? `${num(lv.points)} von ${num(lv.next.at)} Punkten bis „${lv.next.name}“` : `${num(lv.points)} Punkte · höchste Stufe`}</small>
        </div>
        {ch && (
          <div className="ach-ch" title={ch.def}>
            <span className="ach-k">Wochen-Challenge</span>
            <b>{ch.title}</b>
            <div className="bar2" aria-hidden="true"><i style={{ width: `${Math.round(ch.progress * 100)}%` }} /></div>
            <small className="muted">{num(ch.done)} von {num(ch.target)} geschafft</small>
          </div>
        )}
        <div>
          <span className="ach-k">Nächste Meilensteine</span>
          <ul className="ms">
            {next.map((m) => <li key={m.id}><b>{m.name}</b><small>{m.detail}</small></li>)}
            {!next.length && <li><b>Alle Meilensteine erreicht</b></li>}
          </ul>
          {aw.length > 0 && <div className="aw">{aw.map((a) => <span key={a.id} className="pill au" title={a.detail}>{a.name}</span>)}</div>}
        </div>
      </div>
    </Card>
  );
}

function AreaRow({ label, value, gold }: { label: string; value: number | null; gold?: boolean }) {
  return <ProgressRow label={label} value={value == null ? null : Math.round(value * 100)} goal={100} format={(v) => `${v} %`} className={gold ? "gold" : ""} />;
}

/** Soll über alle vergangenen Arbeitstage, je Tag mit der damals gültigen Fassung der Aufgabe. */
function targetRows(L: Ledger, dates: DateStr[], today: DateStr) {
  return currentTaskList(L.versions, today)
    .filter((t) => !t.archived)
    .map((t) => {
      let actual = 0;
      let target = 0;
      for (const d of dates) {
        actual += countOf(L.days, d, t.id);
        if (d > today || isRest(L.days, d)) continue;
        const then = tasksOn(L.versions, d).find((x) => x.id === t.id);
        if (then) target += targetOf(then);
      }
      return { name: t.name, actual, target };
    });
}

function areaValues(L: Ledger, dates: DateStr[], today: DateStr, output: number | null): (number | null)[] {
  return [...CATEGORY_ORDER.map((k) => perfOver(L, dates, today, (t) => t.category === k)?.pct ?? 0), output ?? 0];
}
