"use client";

import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER, CHANNELS, AREAS, type AreaId, type CategoryId, type TaskKind } from "@/lib/domain/catalog";
import { addDays, fmtLong, isoWeek, monday, pad, parseDate, range, weekdayShort, type DateStr } from "@/lib/domain/dates";
import { pct } from "@/lib/domain/format";
import {
  appointmentTotal, countOf, dayDone, dayGoalCount, isRest, outcomeOf, perfOver, shownDayPerf, type Ledger,
} from "@/lib/domain/performance";
import { currentTaskList, targetOf, tasksOn, type Task } from "@/lib/domain/tasks";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { selectDay, useSelectedDay } from "@/lib/store/selected-day";
import { RingWithValue } from "../charts";
import { LimitMeter, useLimit } from "../plan/Gate";
import { Card, CHECK_ICON, NoteField, NumberField } from "../ui";
import { Skeleton } from "../Skeleton";

export default function DayPlanner() {
  const s = useStore();
  const today = useToday();
  const sel = useSelectedDay();
  const [managing, setManaging] = useState(false);
  if (!s || !today) return <Skeleton />;
  const day = sel ?? today;
  const L = ledgerOf(s);
  const rest = isRest(L.days, day);
  const list = tasksOn(L.versions, day);
  const p = shownDayPerf(L, day, today);
  const kw = pad(isoWeek(parseDate(day)).w);

  return (
    <>
      <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <button type="button" className="btn sec sm" onClick={() => selectDay(addDays(day, -1))}>‹ Vortag</button>
        <input
          type="date" value={day} aria-label="Tag wählen" style={{ width: "auto" }}
          onChange={(e) => e.target.value && selectDay(e.target.value)}
        />
        <button type="button" className="btn sec sm" onClick={() => selectDay(addDays(day, 1))}>Folgetag ›</button>
        <button type="button" className="btn sec sm" onClick={() => selectDay(null)} disabled={day === today}>Heute</button>
        <label style={{ display: "flex", gap: 7, alignItems: "center", marginLeft: "auto", fontSize: 13, cursor: "pointer", minHeight: 44 }}>
          <input type="checkbox" checked={rest} onChange={(e) => store.setRest(day, e.target.checked)} style={{ width: 18, height: 18 }} />
          Ruhetag
        </label>
      </div>

      <div className="grid g23">
        <section className="card" aria-label="Aufgaben des Tages">
          <div style={{ display: "flex", gap: 14, alignItems: "center", padding: "14px 16px", borderBottom: "1px solid var(--line2)", background: "linear-gradient(180deg,var(--sf2),var(--surface))" }}>
            <RingWithValue p={rest ? null : p} size={116} stroke={11} fontSize={25} />
            <div style={{ minWidth: 0 }}>
              <div className="mini muted">{weekdayShort(day)}, {fmtLong(day)} · KW {kw}</div>
              <div style={{ fontFamily: "var(--disp)", fontSize: 17, fontWeight: 800, margin: "3px 0 4px" }}>
                {rest ? "Ruhetag" : day === today ? "Heute" : "Tagesplanung"}
              </div>
              <div className="tiny muted">
                {dayGoalCount(L, day) ? `${dayDone(L, day)} von ${dayGoalCount(L, day)} Zielen` : "Keine Ziele an diesem Tag"}
              </div>
              {rest && <div className="tiny muted">Ruhetage zählen nicht in die Quote.</div>}
            </div>
          </div>
          {CATEGORY_ORDER.map((cat) => {
            const inCat = list.filter((t) => t.category === cat);
            if (!inCat.length) return null;
            return (
              <div key={cat}>
                <div className="secthd">
                  <span className="catdot" style={{ background: CATEGORIES[cat].color }} />
                  {CATEGORIES[cat].name}
                </div>
                {inCat.map((t) => (
                  <TaskRow key={t.id} task={t} value={countOf(L.days, day, t.id)} rest={rest} day={day} />
                ))}
              </div>
            );
          })}
          {!list.length && <p className="empty">An diesem Tag galten noch keine Aufgaben.</p>}
          <button type="button" className="btn sec sm" style={{ margin: "12px 14px 14px" }} onClick={() => setManaging(true)}>
            Aufgaben verwalten
          </button>
        </section>

        <div>
          <Outcomes day={day} L={L} />
          <Card title="Tagesnotiz" className="mt">
            <div className="cb">
              <NoteField
                key={day}
                label="Tagesnotiz"
                initial={L.days[day]?.note ?? ""}
                placeholder="Was lief gut, was nicht? Wen musst du morgen anrufen?"
                onSave={(v) => store.setNote(day, v)}
              />
            </div>
          </Card>
        </div>
      </div>

      <Week day={day} today={today} L={L} />
      {managing && <TaskManager today={today} tasks={currentTaskList(L.versions, today)} onClose={() => setManaging(false)} />}
    </>
  );
}

function TaskRow({ task: t, value: v, rest, day }: { task: Task; value: number; rest: boolean; day: DateStr }) {
  const soll = targetOf(t);
  const full = v >= soll;
  const cls = `trow${full ? " full" : ""}${rest ? " rest" : ""}`;
  if (t.kind === "check") {
    return (
      <div className={cls}>
        <button
          type="button" className="tmain one" aria-pressed={full}
          aria-label={`${t.name}, ${full ? "erledigt" : "offen"}`}
          onClick={() => store.toggleCheck(day, t.id)}
        >
          <span className="cbox">{CHECK_ICON}</span>
          <span className="tn">{t.name}</span>
        </button>
      </div>
    );
  }
  return (
    <div className={cls}>
      <button type="button" className="tmain" aria-label={`${t.name} hochzählen`} onClick={() => store.bump(day, t.id, 1)}>
        <span className="tn">{t.name}</span>
        <span className="tbar"><i style={{ width: `${Math.min(100, (v / soll) * 100)}%` }} /></span>
      </button>
      <div className="tcnt" aria-live="polite">{v}<small> / {soll}</small></div>
      <button type="button" className="minus" disabled={v === 0} aria-label={`${t.name} runterzählen`} onClick={() => store.bump(day, t.id, -1)}>−</button>
      <button type="button" className="plus" aria-label={`${t.name} hochzählen`} onClick={() => store.bump(day, t.id, 1)}>+</button>
    </div>
  );
}

function Outcomes({ day, L }: { day: DateStr; L: Ledger }) {
  const o = outcomeOf(L.days, day);
  return (
    <Card title="Ergebnisse des Tages" sub="Termine nach Kanal, damit die Kanalauswertung stimmt">
      <div className="cb">
        <div className="chgrid">
          {CHANNELS.map((ch) => (
            <div className="chbox" key={ch.id}>
              <div className="mini muted">{ch.name}</div>
              <div className="v" aria-label={`Termine ${ch.name}`}>{o.appointments[ch.id]}</div>
              <div style={{ display: "flex", gap: 5, justifyContent: "center" }}>
                <button
                  type="button" className="minus" aria-label={`Termin ${ch.name} abziehen`} disabled={!o.appointments[ch.id]}
                  onClick={() => store.setAppointments(day, ch.id, o.appointments[ch.id] - 1)}
                >−</button>
                <button
                  type="button" className="plus" aria-label={`Termin ${ch.name} hinzufügen`}
                  onClick={() => store.setAppointments(day, ch.id, o.appointments[ch.id] + 1)}
                >+</button>
              </div>
            </div>
          ))}
        </div>
        <div className="tiny muted" style={{ marginBottom: 12 }}>
          Termine gesamt: <b>{appointmentTotal(o)}</b>
        </div>
        <div className="outgrid">
          <NumberField key={`c${day}`} label="Mandanten" value={o.clients} onCommit={(v) => store.setOutcome(day, "clients", v)} />
          <NumberField key={`p${day}`} label="Vertriebspartner" value={o.partners} onCommit={(v) => store.setOutcome(day, "partners", v)} />
          <NumberField key={`r${day}`} label="Umsatz (€)" step={100} value={o.revenue} onCommit={(v) => store.setOutcome(day, "revenue", v)} />
        </div>
      </div>
    </Card>
  );
}

function Week({ day, today, L }: { day: DateStr; today: DateStr; L: Ledger }) {
  const days = range(monday(day), addDays(monday(day), 6));
  const list = tasksOn(L.versions, day);
  const wp = perfOver(L, days, today);
  const pill = wp ? (wp.pct >= 0.8 ? "g" : wp.pct >= 0.5 ? "w" : "c") : "n";
  return (
    <Card
      title="Diese Woche" className="mt"
      sub={`KW ${pad(isoWeek(parseDate(day)).w)}`}
      extra={<span className={`pill ${pill}`}>{wp ? pct(wp.pct) : "–"}</span>}
    >
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Tag</th>
              <th>Status</th>
              {list.map((t) => <th key={t.id} className="num" title={t.name}>{t.name.length > 14 ? `${t.name.slice(0, 13)}…` : t.name}</th>)}
              <th className="num">Perf.</th>
            </tr>
          </thead>
          <tbody>
            {days.map((x) => {
              const p = shownDayPerf(L, x, today);
              return (
                <tr key={x} className={x === day ? "cur" : undefined}>
                  <td>
                    <button type="button" className="linkbtn" onClick={() => selectDay(x === today ? null : x)}>
                      {weekdayShort(x)} {parseDate(x).getDate()}.
                    </button>
                  </td>
                  <td className="tiny muted">{isRest(L.days, x) ? "Ruhetag" : x > today ? "offen" : ""}</td>
                  {list.map((t) => {
                    const v = countOf(L.days, x, t.id);
                    const full = v >= targetOf(t) && v > 0;
                    return (
                      <td key={t.id} className="num" style={full ? { color: "var(--good)", fontWeight: 700 } : undefined}>
                        {x > today && !v ? "–" : t.kind === "check" ? (v ? "✓" : "·") : v}
                      </td>
                    );
                  })}
                  <td className="num" style={{ fontWeight: 700 }}>{pct(p)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * Aufgaben verwalten. Jede Änderung gilt ab heute; vergangene Tage werden
 * weiter mit der Einstellung bewertet, die an dem Tag galt.
 */
function TaskManager({ today, tasks, onClose }: { today: DateStr; tasks: Task[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const save = (next: Task[]) => store.saveTasks(next, today);
  // Tarifgrenze zählt aktive Aufgaben. Bestehende bleiben nutzbar, nur neue ruhen.
  const active = tasks.filter((t) => !t.archived).length;
  const limit = useLimit("tasks", active);
  const blocked = limit !== null && !limit.canCreate;
  const change = (id: string, patch: Partial<Task>) =>
    save(tasks.map((t) => {
      if (t.id !== id) return t;
      const n = { ...t, ...patch };
      if (patch.kind === "check") n.target = 1;
      if (patch.kind === "count" && t.target < 2) n.target = 3;
      return n;
    }));
  const add = () =>
    save([...tasks, {
      // Zufällig statt nur nach Uhrzeit: Zwei Aufgaben mit gleicher Kennung teilten sich sonst ihre Zähler.
      id: `t${globalThis.crypto.randomUUID().slice(0, 8)}`, name: "Neue Aufgabe", kind: "check", target: 1,
      category: "business", area: "input", weight: 1, archived: false,
    }]);

  return (
    <dialog ref={ref} className="dlg" aria-labelledby="tm-title" onClose={onClose}>
      <div className="ch">
        <h2 id="tm-title">Aufgaben verwalten</h2>
        <button type="button" className="icb" style={{ marginLeft: "auto" }} aria-label="Schließen" onClick={() => ref.current?.close()}>✕</button>
      </div>
      <p className="tiny muted" style={{ padding: "12px 16px 0", margin: 0 }}>
        Änderungen gelten ab heute. Vergangene Tage werden weiter mit der Einstellung bewertet, die an dem Tag galt –
        deine alten Auswertungen bleiben also korrekt.
      </p>
      <div style={{ padding: "12px 16px 16px" }}>
        {tasks.map((t) => (
          <div key={t.id} className={`tcard${t.archived ? " arch" : ""}`}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <input
                type="text" defaultValue={t.name} aria-label={`Name der Aufgabe ${t.name}`}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== t.name) change(t.id, { name: v });
                }}
              />
              <button
                type="button" className="icb" title={t.archived ? "Wieder aktivieren" : "Archivieren"}
                aria-label={`${t.name} ${t.archived ? "wieder aktivieren" : "archivieren"}`}
                onClick={() => change(t.id, { archived: !t.archived })}
              >
                {t.archived ? "↺" : "✕"}
              </button>
            </div>
            {t.archived && <p className="mini muted" style={{ margin: "0 0 8px" }}>Archiviert: zählt ab heute nicht mehr, frühere Tage bleiben unverändert.</p>}
            <div className="r2">
              <Select label="Art" value={t.kind} onChange={(v) => change(t.id, { kind: v as TaskKind })}
                options={[["check", "einmal am Tag"], ["count", "mehrfach zählen"]]} />
              <label className="fl">
                Tagessoll
                <input
                  type="number" min={1} defaultValue={t.target} key={`${t.id}-${t.target}-${t.kind}`} disabled={t.kind === "check"}
                  aria-label={`Tagessoll für ${t.name}`}
                  onBlur={(e) => {
                    const v = Math.max(1, Math.round(Number(e.target.value) || 1));
                    if (v !== t.target) change(t.id, { target: v });
                  }}
                />
              </label>
              <Select label="Kategorie" value={t.category} onChange={(v) => change(t.id, { category: v as CategoryId })}
                options={CATEGORY_ORDER.map((k) => [k, CATEGORIES[k].name])} />
              <Select label="Bereich" value={t.area} onChange={(v) => change(t.id, { area: v as AreaId })}
                options={(Object.keys(AREAS) as AreaId[]).map((k) => [k, AREAS[k].name])} />
              <Select label="Gewicht" value={String(t.weight)} onChange={(v) => change(t.id, { weight: Number(v) })}
                options={[["1", "normal"], ["2", "wichtig"], ["3", "sehr wichtig"]]} />
            </div>
          </div>
        ))}
        <LimitMeter resource="tasks" usage={active} className="tm-limit" />
        <button type="button" className="btn sec" onClick={add} disabled={blocked}>+ Neue Aufgabe</button>
      </div>
    </dialog>
  );
}

function Select(props: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="fl">
      {props.label}
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
    </label>
  );
}
