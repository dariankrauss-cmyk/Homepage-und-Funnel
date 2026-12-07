"use client";

/**
 * Zielrechner: rechnet ein Umsatzziel rückwärts in Mandanten, Termine,
 * Gespräche und Kontaktversuche pro Arbeitstag. Jede Annahme trägt ihre
 * Herkunft: aus deinen Daten, Startwert ohne Daten oder von dir eingegeben.
 * Eigene Annahmen bleiben in den Einstellungen (und damit in der Sicherung);
 * Umsatzziel und Arbeitstage sind Gedankenspiele und gelten nur auf der Seite.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MONTHS, monthKey, parseDate, type DateStr } from "@/lib/domain/dates";
import { eur, num, num1, pct } from "@/lib/domain/format";
import {
  ASSUMPTION_INFO, ASSUMPTION_KEYS, MIN_DAYS, SCORE_WINDOW, missingAssumptions, simSteps, simulate, suggestAssumptions,
  withOverrides, workdaysIn, type Assumption, type AssumptionKey, type SimInput,
} from "@/lib/domain/intelligence";
import { ledgerOf } from "@/lib/store/hooks";
import type { StoreSnapshot } from "@/lib/store/local";
import { prefs, usePrefs } from "@/lib/store/prefs";
import { onLeave } from "../ui";

type FieldKey = "revenue" | "workdays" | AssumptionKey;

const isAssumption = (k: FieldKey): k is AssumptionKey => (ASSUMPTION_KEYS as readonly string[]).includes(k);

/** Höchstes Umsatzziel, das der Rechner annimmt; schützt vor Tippfehlern. */
const MAX_REVENUE = 100_000_000;

/** Getippter Text als Wert im Modell, oder null, wenn er nicht gilt. Quoten tippst du in Prozent. */
export function parseSimField(k: FieldKey, raw: string): number | null {
  const t = raw.trim().replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  if (!Number.isFinite(v)) return null;
  if (k === "revenue") return v >= 0 && v <= MAX_REVENUE ? v : null;
  if (k === "workdays") {
    const n = Math.round(v);
    return n >= 1 && n <= 31 ? n : null;
  }
  if (k === "revenuePerClient") return v > 0 && v <= 10_000_000 ? v : null;
  return v > 0 && v <= 100 ? v / 100 : null;
}

const RULE: Record<FieldKey, string> = {
  revenue: "Bitte einen Betrag ab 0 € eingeben.",
  workdays: "Bitte zwischen 1 und 31 Arbeitstage eingeben.",
  revenuePerClient: "Bitte einen Betrag über 0 € eingeben.",
  closeRate: "Bitte eine Quote über 0 bis 100 % eingeben.",
  apptPerTalk: "Bitte eine Quote über 0 bis 100 % eingeben.",
  talkRate: "Bitte eine Quote über 0 bis 100 % eingeben.",
};

const BADGE: Record<Assumption["source"], string> = {
  data: "aus deinen Daten",
  manual: "eigene Annahme",
  default: "Startwert",
};

/** So steht der Wert im Feld, solange niemand tippt. */
function shownValue(k: FieldKey, v: number): string {
  if (k === "revenue" || k === "revenuePerClient") return String(Math.round(v));
  if (k === "workdays") return String(v);
  return String(Math.round(v * 1000) / 10);
}

export function GoalSimulator({ s, today }: { s: StoreSnapshot; today: DateStr }) {
  const p = usePrefs();
  const L = ledgerOf(s);
  const now = parseDate(today);
  const y = now.getFullYear();
  const m = now.getMonth();
  const goalRevenue = s.state.data.goals[monthKey(y, m)]?.revenue ?? 0;
  const wd = workdaysIn(L.days, y, m);

  const [own, setOwn] = useState<{ revenue: number | null; workdays: number | null }>({ revenue: null, workdays: null });
  const [draft, setDraft] = useState<Partial<Record<FieldKey, string>>>({});
  const [err, setErr] = useState<{ k: FieldKey; msg: string } | null>(null);

  const suggested = suggestAssumptions(L, s.state.data.contacts, today);
  const A = withOverrides(suggested, p.sim);
  const committed: Record<FieldKey, number> = {
    revenue: own.revenue ?? goalRevenue,
    workdays: own.workdays ?? wd.value,
    revenuePerClient: A.revenuePerClient.value,
    closeRate: A.closeRate.value,
    apptPerTalk: A.apptPerTalk.value,
    talkRate: A.talkRate.value,
  };
  // Während du tippst, rechnet der Rechner schon mit dem neuen Wert, sofern er gilt.
  const live = (k: FieldKey) => {
    const d = draft[k];
    return d == null ? committed[k] : parseSimField(k, d) ?? committed[k];
  };
  const input: SimInput = {
    revenue: live("revenue"),
    workdays: live("workdays"),
    revenuePerClient: { ...A.revenuePerClient, value: live("revenuePerClient") },
    closeRate: { ...A.closeRate, value: live("closeRate") },
    apptPerTalk: { ...A.apptPerTalk, value: live("apptPerTalk") },
    talkRate: { ...A.talkRate, value: live("talkRate") },
  };
  const r = simulate(input, L, today);
  const steps = simSteps(input, r);
  const missing = missingAssumptions(input);

  const clearOverride = (k: AssumptionKey) =>
    prefs.set((c) => {
      const sim = { ...c.sim };
      delete sim[k];
      return { ...c, sim };
    });

  const commit = (k: FieldKey) => {
    const d = draft[k];
    if (d == null) return;
    setDraft((cur) => {
      const next = { ...cur };
      delete next[k];
      return next;
    });
    if (d.trim() === shownValue(k, committed[k])) return;
    if (!d.trim() && isAssumption(k)) {
      setErr(null);
      clearOverride(k);
      return;
    }
    const v = parseSimField(k, d);
    if (v == null) {
      setErr({ k, msg: RULE[k] });
      return;
    }
    setErr(null);
    if (isAssumption(k)) prefs.set((c) => ({ ...c, sim: { ...c.sim, [k]: v } }));
    else setOwn((o) => ({ ...o, [k]: v }));
  };

  // Wer tippt und dann die App wechselt oder die Seite verlässt, verliert die Annahme nicht.
  const commitAll = useRef<() => void>(() => {});
  useEffect(() => {
    commitAll.current = () => {
      for (const k of Object.keys(draft) as FieldKey[]) if (isAssumption(k)) commit(k);
    };
  });
  const editing = Object.keys(draft).length > 0;
  useEffect(() => (editing ? onLeave(() => commitAll.current()) : undefined), [editing]);
  useEffect(() => () => commitAll.current(), []);

  const field = (k: FieldKey, label: string, badge: { cls: Assumption["source"]; text: string }, basis: ReactNode, reset?: { label: string; run: () => void }) => (
    <SimField
      key={k} k={k} label={label} badge={badge} basis={basis} reset={reset}
      value={draft[k] ?? shownValue(k, committed[k])}
      error={err?.k === k ? err.msg : null}
      onFocus={() => setDraft((cur) => (cur[k] != null ? cur : { ...cur, [k]: shownValue(k, committed[k]) }))}
      onChange={(v) => setDraft((cur) => ({ ...cur, [k]: v }))}
      onCommit={() => commit(k)}
    />
  );

  const revenueOwn = own.revenue != null && own.revenue !== goalRevenue;
  const workdaysOwn = own.workdays != null && own.workdays !== wd.value;
  const monthName = `${MONTHS[m]} ${y}`;

  return (
    <div className="cb">
      <div className="sim">
        <div className="sim-in">
          {field(
            "revenue", "Umsatzziel im Monat (€)",
            revenueOwn ? { cls: "manual", text: "eigene Angabe" } : goalRevenue > 0 ? { cls: "data", text: "Monatsziel" } : { cls: "default", text: "kein Monatsziel" },
            revenueOwn
              ? `Gedankenspiel auf dieser Seite. Dein Monatsziel ${monthName}: ${goalRevenue > 0 ? eur(goalRevenue) : "keins gesetzt"}.`
              : goalRevenue > 0 ? `Aus deinem Monatsziel ${monthName}.` : "Setze oben ein Monatsziel oder trag hier einen Betrag zum Durchrechnen ein.",
            revenueOwn ? { label: "Monatsziel übernehmen", run: () => setOwn((o) => ({ ...o, revenue: null })) } : undefined,
          )}
          {field(
            "workdays", "Arbeitstage im Monat",
            workdaysOwn ? { cls: "manual", text: "eigene Angabe" } : { cls: "data", text: "Kalender" },
            workdaysOwn ? `Gedankenspiel auf dieser Seite. Laut Kalender: ${num(wd.value)}.` : wd.basis,
            workdaysOwn ? { label: "Kalender übernehmen", run: () => setOwn((o) => ({ ...o, workdays: null })) } : undefined,
          )}
          {ASSUMPTION_KEYS.map((k) => {
            const a = A[k];
            const info = ASSUMPTION_INFO[k];
            return field(
              k, `${info.label} (${info.unit === "eur" ? "€" : "%"})`,
              { cls: a.source, text: BADGE[a.source] },
              <>{info.hint} {a.basis}</>,
              a.source === "manual" ? { label: suggested[k].source === "data" ? "Wert aus deinen Daten nehmen" : "Startwert nehmen", run: () => clearOverride(k) } : undefined,
            );
          })}
        </div>

        <div className="sim-out">
          {steps.map((st) => (
            <div key={st.key} className="sim-step">
              <span>{st.label}</span>
              <b>{num(st.value)}</b>
              <small>{st.formula}</small>
            </div>
          ))}
          <div className="sim-step key">
            <span>Kontaktversuche pro Arbeitstag</span>
            <b>{num1(r.perDay.contacts)}</b>
            <small>
              {num(r.contacts)} ÷ {num(input.workdays)} Arbeitstage. Dazu {num1(r.perDay.talks)} Gespräche und {num1(r.perDay.appointments)} Termine pro Tag.
            </small>
          </div>
          <div className="sim-step">
            <span>Dein Tempo</span>
            <b>{r.pace == null ? "–" : num1(r.pace)}</b>
            <small>
              {r.pace == null
                ? `Noch zu wenig Daten: mindestens ${MIN_DAYS} Tage mit Einträgen in den letzten ${SCORE_WINDOW} Tagen.`
                : `Kontaktversuche je gezähltem Tag in den letzten ${SCORE_WINDOW} Tagen.`}
              {r.expected != null && (
                <> Damit kommst du auf etwa <strong>{pct(Math.min(r.expected, 9.99))}</strong> des Ziels{r.expected >= 1 ? " und erreichst es." : "."}</>
              )}
            </small>
          </div>
        </div>
      </div>

      {input.revenue <= 0 && <p className="sim-note">Ohne Umsatzziel gibt es nichts zurückzurechnen. Trag oben ein Monatsziel oder links einen Betrag ein.</p>}
      {missing.length > 0 && (
        <p className="sim-note sim-warn" role="status">
          {missing.map((k) => ASSUMPTION_INFO[k].label).join(", ")} {missing.length === 1 ? "ist" : "sind"} 0. Damit lässt sich nicht rückwärts rechnen. Trag eine eigene Annahme über 0 ein.
        </p>
      )}
      <p className="sim-note">
        So wird gerechnet: Umsatzziel ÷ Umsatz je Mandant = Mandanten, ÷ Abschlussquote = Termine, ÷ Terminquote = Gespräche, ÷ Gesprächsquote = Kontaktversuche.
        Jeder Schritt wird auf ganze Zahlen aufgerundet. Quoten aus deinen Daten: Abschlussquote aus den letzten 90 Tagen, Termin- und Gesprächsquote aus der
        Namensliste (höchste erreichte Stufe je Kontakt), Umsatz je Mandant aus 12 Monaten; dafür braucht es mindestens 10 Termine, Gespräche oder Kontakte
        beziehungsweise 3 Mandanten. Eigene Annahmen bleiben auf diesem Gerät und in deiner Sicherung.
      </p>
    </div>
  );
}

function SimField(props: {
  k: FieldKey;
  label: string;
  badge: { cls: Assumption["source"]; text: string };
  basis: ReactNode;
  reset?: { label: string; run: () => void };
  value: string;
  error: string | null;
  onFocus: () => void;
  onChange: (v: string) => void;
  onCommit: () => void;
}) {
  const id = useId();
  return (
    <div className={`sim-f${props.badge.cls === "manual" ? " own" : ""}`} data-field={props.k}>
      <label htmlFor={id}>
        {props.label}{" "}
        <span className={`src ${props.badge.cls}`}>{props.badge.text}</span>
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={props.value}
        aria-describedby={`${id}-b${props.error ? ` ${id}-e` : ""}`}
        aria-invalid={props.error ? true : undefined}
        onFocus={(e) => {
          props.onFocus();
          e.currentTarget.select();
        }}
        onChange={(e) => props.onChange(e.target.value)}
        onBlur={props.onCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <small id={`${id}-b`}>
        {props.basis}
        {props.reset && (
          <>
            {" "}
            <button type="button" className="linkbtn" onClick={props.reset.run}>{props.reset.label}</button>
          </>
        )}
      </small>
      {props.error && <small id={`${id}-e`} className="sim-err" role="alert">{props.error}</small>}
    </div>
  );
}

/** Beispielansicht für den gesperrten Zustand, mit erfundenen Zahlen. */
export function SimulatorDemo() {
  const rows: [string, string][] = [["Mandanten", "4"], ["Termine", "16"], ["Gespräche", "54"], ["Kontaktversuche", "270"]];
  return (
    <div className="sim-out" style={{ width: "100%" }}>
      {rows.map(([l, v]) => (
        <div key={l} className="sim-step">
          <span>{l}</span>
          <b>{v}</b>
        </div>
      ))}
      <div className="sim-step key">
        <span>Pro Arbeitstag</span>
        <b>13,5</b>
      </div>
    </div>
  );
}
