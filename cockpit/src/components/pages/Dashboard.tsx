"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AREAS, CATEGORIES, CATEGORY_ORDER } from "@/lib/domain/catalog";
import { dueFollowUps, overdueFollowUps } from "@/lib/domain/contacts";
import { fmtLong, fmtShort, monthKey, parseDate, type DateStr } from "@/lib/domain/dates";
import { eur, num, pct } from "@/lib/domain/format";
import { insights } from "@/lib/domain/insights";
import {
  best, countOf, dayDone, dayGoalCount, dayPerf, heatLevel, isRest, perfOver, shownDayPerf, streak,
  sumActivity, sumOutcome, type Ledger,
} from "@/lib/domain/performance";
import { comparableDates, COMPARE, monthDates, prevDates, spanDates, spanLabel, SPANS, type CustomRange, type Span } from "@/lib/domain/periods";
import { outputPerf } from "@/lib/domain/quotas";
import { currentTaskList, targetOf, tasksOn } from "@/lib/domain/tasks";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import { selectDay } from "@/lib/store/selected-day";
import { LineChart, MonthCalendar, Radar, RingWithValue, TargetBars, YearHeatmap } from "../charts";
import { Card, Empty, Kpi, ProgressRow, Trend } from "../ui";

export default function Dashboard() {
  const s = useStore();
  const today = useToday();
  const router = useRouter();
  const [span, setSpan] = useState<Span>("week");
  const [custom, setCustom] = useState<CustomRange | null>(null);
  if (!s || !today) return <p className="muted">Lade deine Daten…</p>;

  const L = ledgerOf(s);
  const contacts = s.state.data.contacts;
  const goals = s.state.data.goals;
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const range = custom ?? { from: today, to: today };
  const dates = spanDates(span, today, range);
  const cmp = comparableDates(span, today, range);
  const vs = COMPARE[span];
  const wk = spanDates("week", today);
  const mNow = monthDates(y, m);
  const pm = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
  const mPrev = monthDates(pm.y, pm.m);

  const dP = shownDayPerf(L, today, today);
  const restToday = isRest(L.days, today);
  const wP = perfOver(L, wk, today);
  const wPp = perfOver(L, prevDates(wk), today);
  const mP = perfOver(L, mNow, today);
  const mPp = perfOver(L, mPrev, today);
  const done = dayDone(L, today);
  const total = dayGoalCount(L, today);
  const b = best(L, today);
  const st = streak(L, today);
  const act = sumActivity(L.days, dates);
  const actCur = sumActivity(L.days, cmp.cur);
  const actPrev = sumActivity(L.days, cmp.prev);
  const out = sumOutcome(L.days, dates);
  const outCur = sumOutcome(L.days, cmp.cur);
  const outPrev = sumOutcome(L.days, cmp.prev);
  const due = dueFollowUps(contacts, today).length;
  const overdue = overdueFollowUps(contacts, today).length;
  const ins = insights(L, contacts, today);
  const goalKey = monthKey(y, m);
  const heatCell = (d: DateStr) => {
    const rest = isRest(L.days, d);
    const p = shownDayPerf(L, d, today);
    return {
      level: heatLevel(p), rest,
      text: rest ? "Ruhetag" : p == null ? "keine Daten" : `${pct(p)} · ${dayDone(L, d)}/${dayGoalCount(L, d)}`,
    };
  };
  const openDay = (d: DateStr) => {
    selectDay(d === today ? null : d);
    router.push("/cockpit/tag");
  };

  return (
    <>
      <div className="kpis">
        <Kpi
          hero label="Tagesperformance" value={pct(dP)}
          sub={restToday ? "Ruhetag" : total ? `${done} von ${total} Zielen erreicht` : "Keine Ziele für heute"}
          progress={dP ?? 0} progressClass={dP != null && dP >= 1 ? "good" : ""}
        />
        <Kpi label="Woche" value={pct(wP?.pct)} sub="gegen Vorwoche" trend={<Trend cur={wP?.pct} prev={wPp?.pct} />} progress={wP?.pct ?? 0} />
        <Kpi label="Monat" value={pct(mP?.pct)} sub="gegen Vormonat" trend={<Trend cur={mP?.pct} prev={mPp?.pct} />} progress={mP?.pct ?? 0} />
        <Kpi label="Erfolgsserie" value={String(st)} unit={st === 1 ? "Tag" : "Tage"} sub={st ? "ab 80 % Tagesziel" : "noch keine Serie"} />
        <Kpi label="Bestleistung" value={pct(b?.pct)} sub={b ? fmtShort(b.date) : "noch keine"} />
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "16px 0 12px" }}>
        <div className="seg" role="group" aria-label="Zeitraum">
          {SPANS.map((sp) => (
            <button
              key={sp.id} type="button" aria-pressed={span === sp.id}
              onClick={() => {
                setSpan(sp.id);
                if (sp.id === "custom" && !custom) setCustom({ from: wk[0], to: today });
              }}
            >
              {sp.name}
            </button>
          ))}
        </div>
        {span === "custom" && (
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            <input type="date" aria-label="Von" value={range.from} style={{ width: "auto" }} onChange={(e) => e.target.value && setCustom({ ...range, from: e.target.value })} />
            <span className="muted">bis</span>
            <input type="date" aria-label="Bis" value={range.to} style={{ width: "auto" }} onChange={(e) => e.target.value && setCustom({ ...range, to: e.target.value })} />
          </span>
        )}
        <span className="tiny muted">{spanLabel(span, today, range)} · {vs.long}</span>
      </div>

      <div className="kpis">
        <Kpi area="inp" label="Online-Akquise" value={num(act.online)} sub={vs.short} trend={<Trend cur={actCur.online} prev={actPrev.online} />} />
        <Kpi area="inp" label="Offline-Akquise" value={num(act.offline)} sub={vs.short} trend={<Trend cur={actCur.offline} prev={actPrev.offline} />} />
        <Kpi area="inp" label="TTV" value={num(act.ttv)} sub={vs.short} trend={<Trend cur={actCur.ttv} prev={actPrev.ttv} />} />
        <Kpi area="inp" label="Calls" value={num(act.calls)} sub={vs.short} trend={<Trend cur={actCur.calls} prev={actPrev.calls} />} />
      </div>
      <div className="kpis" style={{ marginTop: 11 }}>
        <Kpi area="out" label="Vereinbarte Termine" value={num(out.appointments)} sub={vs.short} trend={<Trend cur={outCur.appointments} prev={outPrev.appointments} />} />
        <Kpi area="out" label="Gewonnene Mandanten" value={num(out.clients)} sub={vs.short} trend={<Trend cur={outCur.clients} prev={outPrev.clients} />} />
        <Kpi area="out" label="Gewonnene Vertriebspartner" value={num(out.partners)} sub={vs.short} trend={<Trend cur={outCur.partners} prev={outPrev.partners} />} />
        <Kpi area="out" label="Umsatz" value={eur(out.revenue)} sub={vs.short} trend={<Trend cur={outCur.revenue} prev={outPrev.revenue} />} />
        <Kpi label="Follow-ups" value={String(due)} sub={overdue ? `${overdue} davon überfällig` : "nichts überfällig"} />
      </div>
      <div className="mini muted" style={{ marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap" }}>
        <span><span className="ad inp" style={{ marginRight: 5 }} />Input · was du tust</span>
        <span><span className="ad out" style={{ marginRight: 5 }} />Output · was dabei herauskommt</span>
      </div>

      <Card title="Was jetzt zählt" sub="Abgeleitet aus deinen Eingaben, nicht aus Vermutungen." className="mt">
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

      <div className="grid g23 mt">
        <Card title="Tageszielerreichung" sub={fmtLong(today)}>
          <div className="cb">
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "6px 0" }}>
              <RingWithValue p={dP} size={148} stroke={13} sub={dP == null ? undefined : `${done}/${total}`} />
              <div className="tiny muted">{restToday ? "Ruhetag – zählt nicht in die Quote" : total ? `${done} von ${total} Zielen` : "Keine Ziele für heute"}</div>
            </div>
            <div style={{ marginTop: 6 }}>
              <AreaRow label={`Input · ${AREAS.input.desc}`} value={restToday ? null : dayPerf(L, today, (t) => t.area === "input")} />
              <AreaRow label={`Personal · ${AREAS.personal.desc}`} value={restToday ? null : dayPerf(L, today, (t) => t.area === "personal")} />
              <AreaRow label="Output · Monatsziele" value={outputPerf(L.days, mNow, goals[goalKey])} gold />
            </div>
          </div>
        </Card>
        <Card title="Performance-Entwicklung" sub={spanLabel(span, today, range)}>
          <div className="cb">
            <LineChart
              label="Performance-Entwicklung" max={1} area
              points={dates.map((d) => ({ k: fmtShort(d), v: shownDayPerf(L, d, today) }))}
            />
          </div>
        </Card>
      </div>

      <div className="grid g23 mt">
        <Card title="Soll-Ist im Zeitraum" sub="Summe deiner Aktivitäten gegen die Summe der Tagesziele">
          <div className="cb"><TargetBars rows={targetRows(L, dates, today)} /></div>
        </Card>
        <Card title="Leistungsbereiche" sub={`Bis heute, ${vs.long}`}>
          <div className="cb">
            <Radar
              axes={[...CATEGORY_ORDER.map((k) => CATEGORIES[k].name), "Output"]}
              series={[
                { label: "Vorzeitraum", vals: areaValues(L, cmp.prev, today, outputPerf(L.days, cmp.prev, goals[goalKey])), color: "var(--faint)", fill: 0.05, dash: "4 4" },
                { label: "Zeitraum", vals: areaValues(L, cmp.cur, today, outputPerf(L.days, cmp.cur, goals[goalKey])), color: "var(--s2)", fill: 0.18 },
              ]}
            />
          </div>
          <div className="lgd">
            <span><i style={{ background: "var(--s2)" }} />Zeitraum</span>
            <span><i style={{ background: "var(--faint)" }} />Vorzeitraum</span>
          </div>
        </Card>
      </div>

      <Card title={`Disziplin ${y}`} sub="Ein Feld je Tag. Auswählen öffnet den Tag." className="mt">
        <div className="cb">
          <div className="yhm">
            <YearHeatmap year={y} today={today} cell={heatCell} onPick={openDay} />
          </div>
          <MonthCalendar today={today} cell={heatCell} onPick={openDay} />
        </div>
      </Card>
    </>
  );
}

function AreaRow({ label, value, gold }: { label: string; value: number | null; gold?: boolean }) {
  return <ProgressRow label={label} value={Math.round((value ?? 0) * 100)} goal={100} format={(v) => `${v} %`} className={gold ? "gold" : ""} />;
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
