"use client";

/**
 * Diagramme, handgezeichnet als SVG wie im Prototyp. Farben kommen aus den
 * Theme-Tokens. Ohne Daten erscheint ein Leerzustand, nie ein erfundener Wert.
 */
import { useCallback, useState } from "react";
import { addDays, daysInMonth, fmtLong, fmtShort, monday, MONTHS, parseDate, WEEKDAYS, ymd, type DateStr } from "@/lib/domain/dates";
import { num, pct } from "@/lib/domain/format";
import { countAxis } from "@/lib/domain/scale";
import { useLook } from "@/lib/design/look";
import { Empty } from "./ui";

/** Schriftgröße aus den Einstellungen; Beschriftungen und Ränder wachsen mit. */
const useFontScale = () => useLook().scale;

/**
 * Breite eines Diagramms in CSS-Pixeln. Die SVG-Fläche bekommt genau diese
 * Breite, damit Beschriftungen am Handy wie am Rechner gleich groß sind,
 * statt mit der Fläche zu schrumpfen oder zu wachsen.
 */
function useChartWidth(fallback = 760) {
  const [width, setWidth] = useState(fallback);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const measure = () => {
      // Ungerundet: Sonst weicht die Fläche um Bruchteile ab und die Schrift schrumpft mit.
      const w = el.getBoundingClientRect().width;
      if (w > 0) setWidth(Math.max(260, w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// ---------- Ring ----------

export function Ring({ p, size, stroke = 8, color }: { p: number | null; size: number; stroke?: number; color?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const col = color ?? (p != null && p >= 1 ? "var(--good)" : p != null && p >= 0.5 ? "var(--teal)" : "var(--warn)");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={p == null ? "keine Daten" : pct(p)} style={{ flex: "0 0 auto" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sf3)" strokeWidth={stroke} />
      {p != null && p > 0 && (
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * Math.min(p, 1)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      )}
    </svg>
  );
}

export function RingWithValue({ p, size, stroke, sub, fontSize = 31 }: { p: number | null; size: number; stroke?: number; sub?: string; fontSize?: number }) {
  return (
    <div style={{ position: "relative", display: "grid", placeItems: "center", flex: "0 0 auto" }}>
      <Ring p={p} size={size} stroke={stroke} />
      <div style={{ position: "absolute", textAlign: "center" }}>
        <div style={{ fontFamily: "var(--disp)", fontSize, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1 }}>{pct(p)}</div>
        {sub && <div className="mini muted" style={{ marginTop: 3 }}>{sub}</div>}
      </div>
    </div>
  );
}

// ---------- Linie ----------

export interface Point {
  k: string;
  v: number | null;
}

export function LineChart(props: {
  points: Point[];
  max?: number;
  height?: number;
  color?: string;
  area?: boolean;
  label: string;
  fmtY?: (v: number) => string;
  fmtTip?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [box, W] = useChartWidth();
  const fs = useFontScale();
  const { points } = props;
  const real = points.filter((p) => p.v != null) as { k: string; v: number }[];
  if (!real.length) return <Empty title="Noch keine Daten">Sobald du Tage einträgst, erscheint hier die Entwicklung.</Empty>;
  // Mit festem Maximum (Prozent) vier gleiche Abschnitte, sonst glatte ganze Schritte.
  const axis = props.max != null
    ? { top: props.max, ticks: [0, 1, 2, 3, 4].map((k) => (props.max! * k) / 4) }
    : countAxis(Math.max(...real.map((p) => p.v)));
  const max = axis.top;
  const color = props.color ?? "var(--s2)";
  const fmtY = props.fmtY ?? ((v: number) => `${Math.round(v * 100)}%`);
  const fmtTip = props.fmtTip ?? pct;
  const yLabels = axis.ticks.map(fmtY);
  // Linker Rand so breit wie die längste Achsenbeschriftung.
  const L = Math.max(30, Math.ceil(Math.max(...yLabels.map((t) => t.length)) * 6.6 * fs) + 12);
  const H = props.height ?? (W < 520 ? 200 : 230), R = 16, T = 16, B = Math.round(30 * fs);
  const iw = W - L - R, ih = H - T - B;
  const X = (i: number) => L + (points.length > 1 ? (iw / (points.length - 1)) * i : iw / 2);
  const Y = (v: number) => T + ih - (v / max) * ih;

  let d = "";
  let started = false;
  points.forEach((p, i) => {
    if (p.v == null) {
      started = false;
      return;
    }
    d += `${started ? "L" : "M"}${X(i)} ${Y(p.v)} `;
    started = true;
  });
  const idx = real.map((p) => points.indexOf(p));
  const areaPath = props.area && d
    ? `M${X(idx[0])} ${T + ih} ${d.replace(/^M/, "L")}L${X(idx[idx.length - 1])} ${T + ih}Z`
    : null;
  const last = real[real.length - 1];
  const li = points.indexOf(last);
  // So viele Datumsangaben, wie nebeneinander passen (rund 62 px je Angabe).
  const maxLabels = Math.max(2, Math.min(8, Math.floor(iw / (62 * fs))));
  const step = Math.max(1, Math.ceil((points.length - 1) / (maxLabels - 1)));
  const showKey = (i: number) => i === points.length - 1 || (i % step === 0 && points.length - 1 - i >= step * 0.6);
  const colW = iw / Math.max(1, points.length - 1);

  return (
    <div ref={box} style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ch2" role="img" aria-label={props.label}>
        {axis.ticks.map((v, k) => {
          const y = Y(v);
          return (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke={k === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth={1} />
              <text x={L - 8} y={y + 4} textAnchor="end" fontSize={11 * fs} fill="var(--faint)">{yLabels[k]}</text>
            </g>
          );
        })}
        {points.map((p, i) =>
          !showKey(i) ? null : (
            <text key={i} x={X(i)} y={H - B + 16 * fs} textAnchor="middle" fontSize={11 * fs} fill="var(--faint)">{p.k}</text>
          ),
        )}
        {areaPath && <path d={areaPath} fill={color} fillOpacity={0.1} stroke="none" />}
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(li)} cy={Y(last.v)} r={4.5} fill={color} stroke="var(--surface)" strokeWidth={2} />
        {hover != null && points[hover]?.v != null && (
          <circle cx={X(hover)} cy={Y(points[hover].v!)} r={4} fill="var(--surface)" stroke={color} strokeWidth={2} />
        )}
        {points.map((p, i) => (
          <rect
            key={i} x={X(i) - colW / 2} y={T} width={colW} height={ih} fill="transparent"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {hover != null && (
        <div
          className="tip"
          style={{
            left: `${Math.min(92, Math.max(8, (X(hover) / W) * 100))}%`,
            top: `${((points[hover].v == null ? T + ih : Y(points[hover].v!)) / H) * 100}%`,
          }}
        >
          {points[hover].k}: {points[hover].v == null ? "keine Daten" : fmtTip(points[hover].v!)}
        </div>
      )}
    </div>
  );
}

// ---------- Soll gegen Ist ----------

export function TargetBars({ rows }: { rows: { name: string; actual: number; target: number }[] }) {
  const [box, W] = useChartWidth();
  const fs = useFontScale();
  if (!rows.length) return <Empty title="Keine Aufgaben">Lege zuerst Aufgaben an.</Empty>;
  // Schmal (Handy): Name und Wert über dem Balken, damit er die ganze Breite hat.
  const stacked = W < 520;
  const rowH = Math.round((stacked ? 46 : 34) * Math.max(1, fs)), H = rows.length * rowH + 16;
  const L = stacked ? 0 : Math.round(168 * fs), R = stacked ? 0 : Math.round(70 * fs);
  const iw = W - L - R;
  const maxChars = stacked ? Math.max(12, Math.floor((W - 90 * fs) / (6.8 * fs))) : 24;
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ch2" role="img" aria-label="Soll-Ist-Vergleich">
        {rows.map((r, i) => {
          const y = i * rowH + 8;
          const barY = stacked ? y + 22 * fs : y + 4 + (rowH - 34) / 2;
          const p = r.target > 0 ? Math.min(r.actual / r.target, 1) : 0;
          const done = r.target > 0 && r.actual >= r.target;
          return (
            <g key={i}>
              <text x={stacked ? 0 : L - 10} y={y + 15 * fs} textAnchor={stacked ? "start" : "end"} fontSize={12 * fs} fill="var(--ink2)">
                {r.name.length > maxChars ? `${r.name.slice(0, maxChars - 1)}…` : r.name}
              </text>
              <rect x={L} y={barY} width={iw} height={13} rx={6.5} fill="var(--sf3)" />
              {p > 0 && <rect x={L} y={barY} width={Math.max(4, iw * p)} height={13} rx={6.5} fill={done ? "var(--good)" : "var(--s2)"} />}
              <text
                x={stacked ? W : W - R + 8} y={y + 15 * fs} textAnchor={stacked ? "end" : "start"}
                fontSize={12 * fs} fontWeight={600} fill={done ? "var(--good)" : "var(--ink)"}
              >
                {num(r.actual)} / {num(r.target)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------- Radar ----------

export function Radar({ axes, series }: { axes: string[]; series: { vals: (number | null)[]; color: string; fill?: number; dash?: string; label: string }[] }) {
  const [box, W] = useChartWidth(420);
  const fs = useFontScale();
  const has = series.some((s) => s.vals.some((v) => v != null && v > 0));
  if (!has) return <Empty title="Noch kein Profil">Sobald Aufgaben erledigt sind, siehst du hier deine Leistungsbereiche.</Empty>;
  // Links und rechts Platz für die längste Beschriftung; am Handy wird das Netz kleiner, nicht die Schrift.
  const room = 28 + Math.max(...axes.map((a) => a.length)) * 6.9 * fs;
  const R = Math.max(56, Math.min(108, W / 2 - room)), H = 2 * R + 114, cx = W / 2, cy = H / 2 + 6, n = axes.length;
  const pt = (i: number, r: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const poly = (vals: (number | null)[]) =>
    vals.map((v, i) => {
      const p = pt(i, R * Math.min(v ?? 0, 1));
      return `${i ? "L" : "M"}${p[0]} ${p[1]}`;
    }).join(" ") + "Z";
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} className="ch2" role="img" aria-label="Leistungsbereiche im Vergleich">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <path key={f} d={poly(axes.map(() => f))} fill="none" stroke="var(--grid)" strokeWidth={1} />
        ))}
        {axes.map((a, i) => {
          const p = pt(i, R);
          const lp = pt(i, R + 22);
          return (
            <g key={a}>
              <line x1={cx} y1={cy} x2={p[0]} y2={p[1]} stroke="var(--grid)" strokeWidth={1} />
              <text x={lp[0]} y={lp[1] + 4} textAnchor={lp[0] > cx + 6 ? "start" : lp[0] < cx - 6 ? "end" : "middle"} fontSize={11.5 * fs} fill="var(--muted)">{a}</text>
            </g>
          );
        })}
        {series.map((s) => (
          <g key={s.label}>
            <path d={poly(s.vals)} fill={s.color} fillOpacity={s.fill ?? 0.16} stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeDasharray={s.dash} />
            {!s.dash && s.vals.map((v, i) => {
              const p = pt(i, R * Math.min(v ?? 0, 1));
              return <circle key={i} cx={p[0]} cy={p[1]} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={1.5} />;
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}

// ---------- Jahres-Heatmap ----------

export function YearHeatmap(props: {
  year: number;
  today: DateStr;
  /** Name der Übersicht für Bildschirmleser; Standard „Disziplin <Jahr>“ */
  label?: string;
  cell: (d: DateStr) => { level: 0 | 1 | 2 | 3 | 4 | 5; rest: boolean; text: string };
  onPick: (d: DateStr) => void;
}) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const start = ymd(props.year, 0, 1);
  const end = ymd(props.year, 11, 31);
  const weeks: DateStr[][] = [];
  let d = monday(start);
  let guard = 0;
  while (d <= end && guard++ < 60) {
    const w: DateStr[] = [];
    for (let i = 0; i < 7; i++) {
      w.push(d);
      d = addDays(d, 1);
    }
    weeks.push(w);
  }
  return (
    <div style={{ position: "relative" }} onMouseLeave={() => setTip(null)}>
      <div className="hm" role="grid" aria-label={props.label ?? `Disziplin ${props.year}`}>
        {weeks.map((w) => (
          <div className="hmw" key={w[0]} role="row">
            {w.map((day) => {
              if (day < start || day > end) return <span key={day} className="hmc off" aria-hidden="true" />;
              const c = props.cell(day);
              const cls = c.rest ? "rest" : c.level ? `l${c.level}` : "";
              const label = `${fmtLong(day)}: ${c.text}`;
              return (
                <button
                  key={day} type="button" role="gridcell" className={`hmc ${cls}`} aria-label={label}
                  onClick={() => props.onPick(day)}
                  onMouseEnter={(e) => {
                    const host = e.currentTarget.closest(".hm")!.parentElement!.getBoundingClientRect();
                    const r = e.currentTarget.getBoundingClientRect();
                    setTip({ x: ((r.left - host.left + 6) / host.width) * 100, y: ((r.top - host.top) / host.height) * 100, text: `${fmtShort(day)}: ${c.text}` });
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      {tip && <div className="tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>{tip.text}</div>}
      <div className="hml" aria-hidden="true">
        <span>weniger</span>
        {["var(--sf3)", "var(--f1)", "var(--f2)", "var(--f3)", "var(--f4)", "var(--f5)"].map((c) => <i key={c} style={{ background: c }} />)}
        <span>mehr</span>
        <span style={{ marginLeft: 12, display: "inline-flex", gap: 4, alignItems: "center" }}>
          <i style={{ background: "var(--line)" }} /> Ruhetag
        </span>
      </div>
    </div>
  );
}

/** Kurzlabel eines Tages für Achsen. */
export const axisLabel = (d: DateStr) => fmtShort(d);
export const isFuture = (d: DateStr, today: DateStr) => parseDate(d) > parseDate(today);

// ---------- Monatskalender ----------

/**
 * Für schmale Bildschirme: ein Monat mit Feldern ab 44 px statt der
 * Jahresübersicht, deren Felder zum Tippen zu klein sind. Künftige Tage sind
 * keine Schaltflächen.
 */
export function MonthCalendar(props: {
  today: DateStr;
  cell: (d: DateStr) => { level: 0 | 1 | 2 | 3 | 4 | 5; rest: boolean; text: string };
  onPick: (d: DateStr) => void;
  /** Wovon der Kalender handelt, für Bildschirmleser; Standard „Disziplin“ */
  label?: string;
}) {
  const now = parseDate(props.today);
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const isCurrent = ym.y === now.getFullYear() && ym.m === now.getMonth();
  const shift = (n: number) =>
    setYm(({ y, m }) => {
      const t = y * 12 + m + n;
      return { y: Math.floor(t / 12), m: t - Math.floor(t / 12) * 12 };
    });
  const first = ymd(ym.y, ym.m, 1);
  const lead = (parseDate(first).getDay() + 6) % 7;
  const days = Array.from({ length: daysInMonth(ym.y, ym.m) }, (_, i) => ymd(ym.y, ym.m, i + 1));
  const title = `${MONTHS[ym.m]} ${ym.y}`;
  return (
    <div className="mcal">
      <div className="mcal-h">
        <button type="button" className="btn sec sm" aria-label="Vormonat" onClick={() => shift(-1)}>‹</button>
        <b aria-live="polite">{title}</b>
        <button type="button" className="btn sec sm" aria-label="Folgemonat" disabled={isCurrent} onClick={() => shift(1)}>›</button>
      </div>
      <div className="mcal-g" role="group" aria-label={`${props.label ?? "Disziplin"} ${title}`}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="mcal-wd" aria-hidden="true">{w}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} aria-hidden="true" />
        ))}
        {days.map((d) => {
          const n = parseDate(d).getDate();
          if (d > props.today) return <span key={d} className="mcal-c fut" aria-hidden="true">{n}</span>;
          const c = props.cell(d);
          const cls = c.rest ? "rest" : c.level ? `l${c.level}` : "";
          return (
            <button
              key={d} type="button" className={`mcal-c ${cls}${d === props.today ? " now" : ""}`}
              aria-label={`${fmtLong(d)}: ${c.text}`} onClick={() => props.onPick(d)}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
