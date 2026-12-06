"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { num } from "@/lib/domain/format";

export function Kpi(props: {
  label: string;
  value: string;
  unit?: string;
  sub?: ReactNode;
  trend?: ReactNode;
  progress?: number | null;
  progressClass?: string;
  hero?: boolean;
  area?: "inp" | "out";
}) {
  return (
    <div className={`kpi${props.hero ? " hero" : ""}`}>
      <div className="lb">
        {props.area && <span className={`ad ${props.area}`} aria-hidden="true" />}
        {props.label}
      </div>
      <div className="vl">
        {props.value}
        {props.unit && <small> {props.unit}</small>}
      </div>
      <div className="sb">
        {props.sub}
        {props.trend}
      </div>
      {props.progress != null && (
        <div className="bar2" aria-hidden="true">
          <i className={props.progressClass ?? ""} style={{ width: `${Math.min(100, Math.max(0, props.progress * 100))}%` }} />
        </div>
      )}
    </div>
  );
}

/** Veränderung gegenüber dem Vorzeitraum. Ohne Vergleichswert „–“. */
export function Trend({ cur, prev }: { cur: number | null | undefined; prev: number | null | undefined }) {
  if (cur == null || prev == null || prev === 0) return <span className="trend fl">–</span>;
  const d = (cur - prev) / Math.abs(prev);
  const flat = Math.abs(d) < 0.005;
  const cls = flat ? "fl" : d > 0 ? "up" : "dn";
  const label = flat ? "unverändert" : d > 0 ? "gestiegen um" : "gesunken um";
  return (
    <span className={`trend ${cls}`} aria-label={`${label} ${num(Math.abs(Math.round(d * 100)))} Prozent`}>
      {flat ? "→" : d > 0 ? "▲" : "▼"} {num(Math.abs(Math.round(d * 100)))} %
    </span>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Card(props: { title: string; sub?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; level?: 2 | 3 }) {
  const H = props.level === 3 ? "h3" : "h2";
  return (
    <section className={`card ${props.className ?? ""}`}>
      <div className="ch">
        <H>{props.title}</H>
        {props.sub != null && <div className="sub">{props.sub}</div>}
        {props.extra}
      </div>
      {props.children}
    </section>
  );
}

export function ProgressRow(props: { label: string; value: number; goal: number; format?: (v: number) => string; className?: string }) {
  const f = props.format ?? num;
  const reached = props.goal > 0 && props.value >= props.goal;
  return (
    <div style={{ marginBottom: 11 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 12.8 }}>
        <span>{props.label}</span>
        <span style={{ marginLeft: "auto", fontWeight: 700 }}>
          {f(props.value)} / {props.goal > 0 ? f(props.goal) : "kein Ziel"}
        </span>
      </div>
      <div className="bar2" aria-hidden="true">
        <i className={reached ? "good" : props.className ?? ""} style={{ width: `${props.goal > 0 ? Math.min(100, (props.value / props.goal) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

/**
 * Zahlenfeld mit eigenem Entwurf: Während das Feld den Fokus hat, überschreibt
 * kein Speichervorgang den getippten Wert. Übernommen wird beim Verlassen oder Enter.
 */
/** Ruft fn auf, wenn die Seite verlassen oder in den Hintergrund geschickt wird. Gibt eine Abmeldung zurück. */
function onLeave(fn: () => void): () => void {
  const onVis = () => {
    if (document.visibilityState === "hidden") fn();
  };
  window.addEventListener("pagehide", fn);
  document.addEventListener("visibilitychange", onVis);
  return () => {
    window.removeEventListener("pagehide", fn);
    document.removeEventListener("visibilitychange", onVis);
  };
}

export function NumberField(props: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  hideLabel?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (props.value ? String(props.value) : "0");
  const commit = () => {
    if (draft == null) return;
    const v = Math.max(0, Number(draft.replace(",", ".")) || 0);
    setDraft(null);
    if (v !== props.value) props.onCommit(v);
  };
  // Wer tippt und dann den Tab schließt oder die App wechselt, verliert nichts.
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  const editing = draft != null;
  useEffect(() => (editing ? onLeave(() => commitRef.current()) : undefined), [editing]);
  return (
    <div>
      <label className={props.hideLabel ? "sr-only" : "fl"}>
        {props.label}
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step={props.step ?? 1}
          value={shown}
          aria-label={props.label}
          onFocus={(e) => {
            setDraft(shown);
            e.currentTarget.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
    </div>
  );
}

/** Mehrzeilige Notiz: speichert gebündelt beim Tippen und beim Verlassen, wird von außen nicht überschrieben. */
export function NoteField(props: { label: string; initial: string; placeholder?: string; onSave: (v: string) => void }) {
  const timer = useRef<number | null>(null);
  const latest = useRef(props.initial);
  const saveRef = useRef(props.onSave);
  useEffect(() => {
    saveRef.current = props.onSave;
  });
  const flushRef = useRef(() => {
    if (timer.current == null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    saveRef.current(latest.current);
  });
  // Beim Verlassen der Seite, beim App-Wechsel und beim Abbauen nichts verlieren.
  useEffect(() => {
    const flush = flushRef.current;
    const off = onLeave(flush);
    return () => {
      off();
      flush();
    };
  }, []);
  return (
    <textarea
      defaultValue={props.initial}
      placeholder={props.placeholder}
      aria-label={props.label}
      onChange={(e) => {
        latest.current = e.target.value;
        if (timer.current != null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          saveRef.current(latest.current);
        }, 600);
      }}
      onBlur={() => flushRef.current()}
    />
  );
}

export const CHECK_ICON = (
  <svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">
    <path d="M2.4 7.3l3 3L11.6 4" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
