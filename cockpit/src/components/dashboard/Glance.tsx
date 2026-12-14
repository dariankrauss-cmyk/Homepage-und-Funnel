"use client";

/**
 * Darstellung der Kurzansichten (lib/dashboard/glance.ts): Symbol, Name, ein
 * Wert mit Ring oder Linie, wenige Worte; mittel zusätzlich Balken. Das ganze
 * Widget ist eine Schaltfläche, die die Details öffnet.
 */
import { useId, type ReactNode } from "react";
import type { Glance, GlanceDot, GlanceRow, Tone } from "@/lib/dashboard/glance";
import type { WidgetIcon } from "@/lib/dashboard/tiles";
import { fmtLong } from "@/lib/domain/dates";
import { num, pct } from "@/lib/domain/format";
import { CountText, Trend } from "../ui";
import { WidgetGlyph } from "./icons";

/** Zeilen, die ein kleines Widget ohne Bild unter der Zahl zeigt */
const S_ROWS = 2;

export const TONE_COLOR: Record<Tone, string> = {
  good: "var(--good)", teal: "var(--teal)", warn: "var(--warn)", crit: "var(--crit)", gold: "var(--gold)", neutral: "var(--faint)",
};

/** Rahmen eines Widgets in klein und mittel. children liegen über der Fläche, die die Details öffnet. */
export function WidgetFace(props: {
  title: string;
  icon: WidgetIcon;
  tone: Tone;
  size: "s" | "m" | "l";
  onOpen: () => void;
  children: ReactNode;
  /** Bedienelemente rechts im Kopf, etwa „Feld hinzufügen“ */
  actions?: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section className={`widget w-${props.size} t-${props.tone}${props.className ? ` ${props.className}` : ""}`} aria-labelledby={id}>
      <div className="w-h">
        <span className="w-ic"><WidgetGlyph icon={props.icon} /></span>
        <h2 id={id}>{props.title}</h2>
        {props.actions}
      </div>
      {props.children}
      <button type="button" className="w-open" aria-label={`${props.title} öffnen`} onClick={props.onOpen} />
    </section>
  );
}

/** Ring ohne eigene Beschriftung: Der Wert steht als Text daneben oder darin. */
export function ToneRing({ p, size, stroke = 7, tone }: { p: number | null; size: number; stroke?: number; tone: Tone }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false" className="t-ring">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sf3)" strokeWidth={stroke} />
      {p != null && p > 0 && (
        <circle
          className="t-ring-v" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TONE_COLOR[tone]} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * Math.min(p, 1)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}

export function GlanceBody({ g, size }: { g: Glance; size: "s" | "m" }) {
  const m = size === "m";
  const main = (
    <div className="gl-main">
      {g.radar ? (
        <MiniRadar r={g.radar} size={m ? 116 : 92} />
      ) : g.ring !== undefined ? (
        <div className="gl-ring">
          <ToneRing p={g.ring} size={m ? 88 : 72} stroke={m ? 8 : 7} tone={g.tone} />
          <b><CountText value={g.value} /></b>
        </div>
      ) : g.value ? (
        <b className="gl-v"><CountText value={g.value} />{g.unit && <small> {g.unit}</small>}</b>
      ) : null}
      <span className="gl-c">{g.caption}</span>
      {g.trend && (
        <span className="gl-t" title={g.trend.label}>
          <Trend cur={g.trend.cur} prev={g.trend.prev} />
          <span className="sr-only"> {g.trend.label}</span>
        </span>
      )}
    </div>
  );
  // Klein: ein Bild unter dem Wert; steht nur eine Zahl da, die ersten zwei Zeilen.
  // Mittel: daneben Balken, sonst Linie oder Punkte in groß.
  const picture = g.spark ? <Spark values={g.spark} tone={g.tone} /> : g.dots ? <Dots dots={m ? g.dots : g.dots.slice(-14)} /> : null;
  if (!m) {
    const plain = !picture && g.ring === undefined && !g.radar && g.rows?.length;
    return (
      <div className="gl gl-s">
        {main}
        {plain ? <Rows rows={g.rows!.slice(0, S_ROWS)} /> : picture}
      </div>
    );
  }
  return (
    <div className="gl gl-m">
      {main}
      <div className="gl-side">{g.rows?.length && !g.spark && !g.dots ? <Rows rows={g.rows} /> : picture}</div>
    </div>
  );
}

export function Rows({ rows }: { rows: readonly GlanceRow[] }) {
  return (
    <ul className="gl-rows">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className={`t-${r.tone}${r.p === undefined ? " nobar" : ""}`}>
          <span className="gl-rl">{r.label}</span>
          {r.value && <span className="gl-rv">{r.value}</span>}
          {r.p !== undefined && (
            <span className="gl-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(1, Math.max(0, r.p ?? 0)) * 100}%` }} />
              {r.mark != null && <em style={{ left: `${Math.min(1, Math.max(0, r.mark)) * 100}%` }} />}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Kleine Linie 0 bis 100 %; Lücken bleiben Lücken. Die Werte stehen in der ganzen Karte. */
export function Spark({ values, tone }: { values: readonly (number | null)[]; tone: Tone }) {
  const n = values.length;
  const pts = values.map((v, i) => (v == null ? null : { x: n > 1 ? (i / (n - 1)) * 100 : 50, y: 30 - Math.min(1, Math.max(0, v)) * 28 }));
  const segs: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  for (const p of pts) {
    if (p) cur.push(p);
    else if (cur.length) {
      segs.push(cur);
      cur = [];
    }
  }
  if (cur.length) segs.push(cur);
  const last = [...pts].reverse().find(Boolean) ?? null;
  const shown = pts.filter(Boolean).length;
  return (
    <div className="gl-spark" aria-hidden="true">
      {shown ? (
        <>
          <svg viewBox="0 0 100 32" preserveAspectRatio="none">
            <line x1="0" x2="100" y1="2" y2="2" className="gl-spark-goal" />
            {segs.map((s, i) => (
              <g key={i}>
                {s.length > 1 && <path d={`M${s[0].x} 32 ${s.map((p) => `L${p.x} ${p.y}`).join(" ")} L${s[s.length - 1].x} 32Z`} fill={TONE_COLOR[tone]} opacity={0.12} />}
                <polyline points={s.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={TONE_COLOR[tone]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
          {last && <span className="gl-spark-dot" style={{ left: `${last.x}%`, top: `${(last.y / 32) * 100}%`, background: TONE_COLOR[tone] }} />}
        </>
      ) : <span className="gl-spark-none" />}
    </div>
  );
}

/** Tage als Punkte, eine Zeile je Woche (Montag bis Sonntag). */
export function Dots({ dots }: { dots: readonly GlanceDot[] }) {
  const counted = dots.filter((d) => !d.future && !d.rest && d.level > 0).length;
  const hit = dots.filter((d) => !d.future && !d.rest && d.level >= 4).length;
  return (
    <div className="gl-dots" role="img" aria-label={`Letzte ${num(Math.ceil(dots.length / 7))} Wochen: ${num(hit)} von ${num(counted)} Tagen mit Einträgen ab 80 %`}>
      {dots.map((d) => (
        <span key={d.date} className={`gd${d.future ? " off" : d.rest ? " rest" : d.level ? ` l${d.level}` : ""}`} title={d.future ? undefined : `${fmtLong(d.date)}: ${d.text}`} />
      ))}
    </div>
  );
}

/** Kleines Netz: Fläche im Zeitraum, gestrichelt der Vorzeitraum. */
export function MiniRadar({ r, size }: { r: NonNullable<Glance["radar"]>; size: number }) {
  const n = r.labels.length;
  const c = size / 2;
  const R = c - 6;
  const at = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i / n) * 2 * Math.PI;
    return `${(c + Math.cos(a) * R * v).toFixed(1)},${(c + Math.sin(a) * R * v).toFixed(1)}`;
  };
  const poly = (vals: readonly (number | null)[]) => vals.map((v, i) => at(i, Math.min(1, Math.max(0, v ?? 0)))).join(" ");
  const hasPrev = r.prev.some((v) => v != null);
  const hasCur = r.cur.some((v) => v != null);
  const label = r.labels.map((l, i) => `${l} ${pct(r.cur[i])}`).join(", ");
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={hasCur ? label : "noch keine Daten"} className="gl-radar">
      {[0.5, 1].map((k) => <polygon key={k} points={r.labels.map((_, i) => at(i, k)).join(" ")} fill="none" stroke="var(--grid)" strokeWidth={1} />)}
      {r.labels.map((_, i) => <line key={i} x1={c} y1={c} x2={at(i, 1).split(",")[0]} y2={at(i, 1).split(",")[1]} stroke="var(--grid)" strokeWidth={1} />)}
      {hasPrev && <polygon points={poly(r.prev)} fill="none" stroke="var(--faint)" strokeWidth={1.4} strokeDasharray="3 3" />}
      {hasCur && <polygon points={poly(r.cur)} fill="var(--s2)" fillOpacity={0.22} stroke="var(--s2)" strokeWidth={1.8} strokeLinejoin="round" />}
    </svg>
  );
}
