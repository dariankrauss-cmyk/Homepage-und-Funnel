"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { num } from "@/lib/domain/format";
import { useReducedMotion } from "@/lib/url";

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
        {/* Eigenes Element: In der Flex-Zeile greift die Auslassung „…“ nur so. */}
        <span className="lt" title={props.label}>{props.label}</span>
      </div>
      <div className="vl">
        <CountText value={props.value} />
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

/** Umschalter aus Knöpfen, als Gruppe beschriftet (aria-pressed je Knopf). */
export function Seg<T extends string | number>(props: { label: string; value: T; options: { v: T; name: string }[]; onChange: (v: T) => void }) {
  // Eigene Kennung statt der Beschriftung: Leerzeichen in einer id machen aria-labelledby wirkungslos.
  const id = useId();
  return (
    <div className="set-row">
      <span className="set-l" id={id}>{props.label}</span>
      <div className="seg" role="group" aria-labelledby={id}>
        {props.options.map((o) => (
          <button key={String(o.v)} type="button" aria-pressed={o.v === props.value} onClick={() => props.onChange(o.v)}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Karte mit Überschrift. Die Überschrift benennt den Bereich, damit er sich ansteuern lässt. */
export function Card(props: {
  title: string; sub?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; level?: 2 | 3;
  /** Sprungmarke, etwa für /cockpit/ziele#zielrechner */
  id?: string;
}) {
  const H = props.level === 3 ? "h3" : "h2";
  const id = useId();
  return (
    <section id={props.id} className={`card ${props.className ?? ""}`} aria-labelledby={id}>
      <div className="ch">
        <H id={id}>{props.title}</H>
        {props.sub != null && <div className="sub">{props.sub}</div>}
        {props.extra}
      </div>
      {props.children}
    </section>
  );
}

/** Ist gegen Soll. Ohne Ist (null) steht „–“, ohne Soll „kein Ziel“; beides füllt keinen Balken. */
export function ProgressRow(props: { label: string; value: number | null; goal: number; format?: (v: number) => string; className?: string }) {
  const f = props.format ?? num;
  const v = props.value;
  const reached = v != null && props.goal > 0 && v >= props.goal;
  const width = v != null && props.goal > 0 ? Math.min(100, (v / props.goal) * 100) : 0;
  return (
    <div style={{ marginBottom: 11 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", fontSize: 12.8 }}>
        <span>{props.label}</span>
        <span style={{ marginLeft: "auto", fontWeight: 700 }}>
          {v == null ? "–" : f(v)} / {props.goal > 0 ? f(props.goal) : "kein Ziel"}
        </span>
      </div>
      <div className="bar2" aria-hidden="true">
        <i className={reached ? "good" : props.className ?? ""} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

/** Ruft fn auf, wenn die Seite verlassen oder in den Hintergrund geschickt wird. Gibt eine Abmeldung zurück. */
export function onLeave(fn: () => void): () => void {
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

/**
 * Entwurf für ein Zahlenfeld: Während das Feld den Fokus hat, überschreibt kein
 * Speichervorgang den getippten Wert. Übernommen wird beim Verlassen, mit Enter
 * und wenn die Seite in den Hintergrund geht. Gibt die Eigenschaften fürs <input> zurück.
 */
function useNumberDraft(value: number, onCommit: (v: number) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value ? String(value) : "0");
  const commit = () => {
    if (draft == null) return;
    const v = Math.max(0, Number(draft.replace(",", ".")) || 0);
    setDraft(null);
    if (v !== value) onCommit(v);
  };
  // Wer tippt und dann den Tab schließt oder die App wechselt, verliert nichts.
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  const editing = draft != null;
  useEffect(() => (editing ? onLeave(() => commitRef.current()) : undefined), [editing]);
  return {
    value: shown,
    onFocus: (e: FocusEvent<HTMLInputElement>) => {
      setDraft(shown);
      e.currentTarget.select();
    },
    onChange: (e: ChangeEvent<HTMLInputElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") e.currentTarget.blur();
    },
  };
}

/**
 * Zahlenfeld mit eigenem Entwurf: Während das Feld den Fokus hat, überschreibt
 * kein Speichervorgang den getippten Wert. Übernommen wird beim Verlassen oder Enter.
 */
export function NumberField(props: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  step?: number;
  /** Beschriftung nur für Bildschirmleser; das Feld bleibt sichtbar. */
  hideLabel?: boolean;
  /** Ausführlicherer Name für Bildschirmleser, wenn die Beschriftung allein mehrdeutig ist. */
  ariaLabel?: string;
  /** Einheit rechts im Feld, etwa „€“ */
  unit?: string;
  className?: string;
}) {
  const draft = useNumberDraft(props.value, props.onCommit);
  const input = (
    <input type="number" inputMode="decimal" min={0} step={props.step ?? 1} aria-label={props.ariaLabel ?? props.label} {...draft} />
  );
  return (
    <div className={props.className}>
      <label className={props.hideLabel ? "numf" : "fl numf"}>
        {props.hideLabel ? <span className="sr-only">{props.label}</span> : props.label}
        {props.unit ? (
          <span className="numf-u">
            {input}
            <span aria-hidden="true">{props.unit}</span>
          </span>
        ) : input}
      </label>
    </div>
  );
}

/**
 * Zähler: Minus, Zahl, Plus. Die Zahl ist ein Eingabefeld, damit sich größere
 * Werte nachtragen lassen. Ganze Zahlen ab 0. `stack` setzt die Knöpfe unter
 * die Zahl (für schmale Kacheln).
 */
export function Stepper(props: {
  /** Sichtbarer Name; daraus entstehen die Namen für Bildschirmleser. */
  label: string;
  value: number;
  onSet: (v: number) => void;
  stack?: boolean;
  /** Abweichende Namen für Bildschirmleser */
  names?: { value?: string; minus?: string; plus?: string };
}) {
  const v = props.value;
  const draft = useNumberDraft(v, (n) => props.onSet(Math.round(n)));
  const minus = (
    <button
      type="button" className="minus" disabled={v <= 0}
      aria-label={props.names?.minus ?? `${props.label} abziehen`} onClick={() => props.onSet(v - 1)}
    >−</button>
  );
  const plus = (
    <button type="button" className="plus" aria-label={props.names?.plus ?? `${props.label} hinzufügen`} onClick={() => props.onSet(v + 1)}>+</button>
  );
  const input = (
    <input className="step-v" type="number" inputMode="numeric" min={0} step={1} aria-label={props.names?.value ?? props.label} {...draft} />
  );
  return props.stack ? (
    <div className="step stack">{input}<div className="step-b">{minus}{plus}</div></div>
  ) : (
    <div className="step">{minus}{input}{plus}</div>
  );
}

/**
 * Einzeiliges Textfeld mit eigenem Entwurf wie NumberField: Während du tippst,
 * überschreibt kein Speichervorgang den Text. Übernommen wird beim Verlassen
 * des Felds, mit Enter und wenn die Seite in den Hintergrund geht.
 */
export function TextField(props: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  /** Leerer Text wird nicht übernommen, das Feld zeigt wieder den alten Wert. */
  required?: boolean;
  /** Art der Eingabe für Tastatur und Autofill am Handy; Standard ist Text. */
  type?: "text" | "email" | "tel" | "url";
  autoComplete?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft == null) return;
    const v = draft.trim();
    setDraft(null);
    if (props.required && !v) return;
    if (v !== props.value) props.onCommit(v);
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  const editing = draft != null;
  useEffect(() => (editing ? onLeave(() => commitRef.current()) : undefined), [editing]);
  // Schließt sich ein Dialog, während du tippst, gilt der Text trotzdem.
  useEffect(() => () => commitRef.current(), []);
  return (
    <label className="fl">
      {props.label}
      <input
        type={props.type ?? "text"}
        aria-label={props.label}
        autoComplete={props.autoComplete}
        value={draft ?? props.value}
        placeholder={props.placeholder}
        maxLength={props.maxLength ?? 200}
        onFocus={() => setDraft(draft ?? props.value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** Datumsfeld: Jede Wahl gilt sofort. Leeren entfernt das Datum. */
export function DateField(props: { label: string; value: string; onCommit: (v: string) => void }) {
  return (
    <label className="fl">
      {props.label}
      <input
        type="date"
        aria-label={props.label}
        value={props.value}
        onChange={(e) => {
          const v = e.target.value;
          if (v !== props.value && (v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v))) props.onCommit(v);
        }}
      />
    </label>
  );
}

/** Mehrzeilige Notiz: speichert gebündelt beim Tippen und beim Verlassen, wird von außen nicht überschrieben. */
export function NoteField(props: { label: string; initial: string; placeholder?: string; id?: string; maxLength?: number; onSave: (v: string) => void }) {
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
      id={props.id}
      maxLength={props.maxLength ?? 20000}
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

/** Dialog mit Überschrift, öffnet sich beim Einblenden, schließt mit Escape und ✕. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode; size?: "narrow" | "wide"; className?: string; extra?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`dlg ${props.size ?? ""} ${props.className ?? ""}`} aria-labelledby={id} onClose={props.onClose}>
      <div className="ch">
        <h2 id={id}>{props.title}</h2>
        {props.extra}
        <button type="button" className="icb" style={{ marginLeft: "auto" }} aria-label="Schließen" onClick={() => ref.current?.close()}>✕</button>
      </div>
      {props.children}
    </dialog>
  );
}

/** Zählt beim Erscheinen und bei Änderungen sanft zur Zahl; ohne Bewegung sofort. */
export function useCountUp(target: number, ms = 520): number {
  const calm = useReducedMotion();
  const [shown, setShown] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (calm) {
      from.current = target;
      return;
    }
    const start = from.current;
    let raf = 0;
    let t0: number | null = null;
    const step = (t: number) => {
      if (t0 == null) t0 = t;
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      setShown(start + (target - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, ms, calm]);
  return calm ? target : shown;
}

const NUM_TEXT = /^(\d{1,3}(?:\.\d{3})*|\d+)(\s.*)?$/;

/** Zeigt einen formatierten Wert; ist er eine ganze Zahl, zählt er hoch. */
export function CountText({ value }: { value: string }) {
  const m = NUM_TEXT.exec(value);
  const target = m ? Number(m[1].replace(/\./g, "")) : 0;
  const n = useCountUp(target);
  if (!m) return <>{value}</>;
  return <>{Math.round(n).toLocaleString("de-DE")}{m[2] ?? ""}</>;
}
