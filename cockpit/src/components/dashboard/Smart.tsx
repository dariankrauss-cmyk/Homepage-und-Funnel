"use client";

/**
 * Bausteine der Erkenntnisse: Lagebild, Leistungskette und Erkenntnisliste.
 * Die Rechnung steht in lib/domain (lage, chain, smart); was der Tarif zeigt,
 * entscheidet die Seite über plan/Gate. Hier wird nur dargestellt.
 */
import Link from "next/link";
import { Fragment, useState } from "react";
import type { Chain, ChainStep, StepKey } from "@/lib/domain/chain";
import { eur, num, num1, pct, pct1 } from "@/lib/domain/format";
import { fmtPerDay, type Forecast } from "@/lib/domain/intelligence";
import type { Gap, GoalStatus, Kurs, Stand } from "@/lib/domain/lage";
import { KIND_LABEL, type Evidence as Ev, type SmartInsight } from "@/lib/domain/smart";
import { Ring } from "../charts";
import { PlanHint } from "../plan/Gate";
import { Trend } from "../ui";

/** Beleg oder Vermutung, mit Zeichen und Wort, nie nur über die Farbe. */
export function Evidence({ e }: { e: Ev }) {
  return e === "beleg" ? (
    <span className="ev ev-b" title="Beleg: direkt aus deinen Einträgen gezählt.">
      <span aria-hidden="true">✓</span> Beleg
    </span>
  ) : (
    <span className="ev ev-v" title="Vermutung: Hochrechnung oder Umrechnung mit deinen Quoten, nicht sicher.">
      <span aria-hidden="true">≈</span> Vermutung
    </span>
  );
}

const STATUS_ICON: Record<GoalStatus, string> = { erreicht: "✓", "im Plan": "✓", "hinter Plan": "▼" };
const statusClass = (s: GoalStatus) => (s === "hinter Plan" ? "behind" : s === "erreicht" ? "done" : "ok");
/** Ziffern mit höchstens einer Nachkommastelle, ganze Zahlen ohne „,0“. */
const n1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? num(r) : num1(r);
};

export interface NextStep {
  id: string;
  title: string;
  text?: string;
  href: string;
}

/**
 * Die vier Fragen in fünf Sekunden: Wo stehe ich? Bin ich auf Kurs? Wo
 * verliere ich Potenzial? Was tue ich heute?
 */
export function Lagebild(props: {
  st: Stand;
  kurs: Kurs;
  /** Hochrechnung je Ziel; null ohne Prognose-Freischaltung */
  forecast: Forecast[] | null;
  potential: SmartInsight | null;
  /** Tiefe Analysen freigeschaltet (Euro-Potenzial) */
  deep: boolean;
  gap: { gap: Gap | null; tracked: number };
  spanLabel: string;
  steps: NextStep[];
}) {
  const { st, kurs, forecast, potential, deep, gap, spanLabel, steps } = props;
  const fmt = (k: string, v: number) => (k === "revenue" ? eur(v) : num(v));
  return (
    <div className="lage-g">
      <section className="lc" aria-labelledby="lq-stand">
        <h3 className="lq" id="lq-stand">Stand</h3>
        <div className="lc-main">
          <Ring p={st.rest ? null : st.today} size={56} stroke={7} />
          <div>
            <b className="lv">{st.rest ? "Ruhetag" : pct(st.today)}</b>
            <span className="ls">{st.rest ? "zählt nicht in die Quote" : st.total ? `heute · ${num(st.done)} von ${num(st.total)} Zielen` : "keine Ziele für heute"}</span>
          </div>
        </div>
        <dl className="lc-mini">
          <div title="Woche gegen Vorwoche">
            <dt>Woche</dt>
            <dd>{pct(st.week)} <Trend cur={st.week} prev={st.weekPrev} /></dd>
          </div>
          <div title="Monat gegen Vormonat">
            <dt>Monat</dt>
            <dd>{pct(st.month)} <Trend cur={st.month} prev={st.monthPrev} /></dd>
          </div>
        </dl>
        <p className="lc-basis x-detail">Erfüllung deiner Tagesziele, gewichtet. Trends gegen Vorwoche und Vormonat. Ruhetage zählen nicht.</p>
      </section>

      <section className="lc" aria-labelledby="lq-kurs">
        <h3 className="lq" id="lq-kurs">Kurs <span className="lq-r">Tag {num(kurs.day)} von {num(kurs.days)}</span></h3>
        {kurs.rows.length ? (
          <>
            <ul className="kurs">
              {kurs.rows.map((r) => {
                const f = forecast?.find((x) => x.key === r.key);
                return (
                  <li key={r.key} className={`kr ${statusClass(r.status)}`}>
                    <span className="kr-l">{r.label}</span>
                    <span className="kr-v">{fmt(r.key, r.actual)}<small> / {fmt(r.key, r.goal)}</small></span>
                    <span
                      className="kr-bar" role="img"
                      aria-label={`${pct(r.actual / r.goal)} des Ziels erreicht, Soll bis heute ${pct(kurs.elapsed)}`}
                    >
                      <i style={{ width: `${Math.min(100, (r.actual / r.goal) * 100)}%` }} />
                      <em style={{ left: `${kurs.elapsed * 100}%` }} />
                    </span>
                    <span className="kr-s"><span aria-hidden="true">{STATUS_ICON[r.status]}</span> {r.status}</span>
                    <span className="kr-x x-detail">
                      Soll bis heute {r.key === "revenue" ? eur(r.due) : n1(r.due)}
                      {f && ` · Hochrechnung ${fmt(r.key, Math.round(f.projected))} · nötig ${fmtPerDay(r.key, f.perDayNeeded, true)} pro Tag`}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="kr-lg"><em aria-hidden="true" /> Soll bis heute ({pct(kurs.elapsed)} des Monats)</p>
          </>
        ) : (
          <>
            {st.started && (
              <div className="lc-main">
                <div>
                  <b className="lv">{num(st.streak)} {st.streak === 1 ? "Tag" : "Tage"}</b>
                  <span className="ls">Erfolgsserie, ab 80 % je Tag</span>
                </div>
              </div>
            )}
            <p className="lc-empty">Kein Monatsziel gesetzt. <Link href="/cockpit/ziele">Ziel setzen</Link></p>
          </>
        )}
      </section>

      <section className="lc" aria-labelledby="lq-pot">
        <h3 className="lq" id="lq-pot">Potenzial <span className="lq-r">{spanLabel}</span></h3>
        {potential ? (
          <>
            {potential.figure && (
              <div className="lc-fig">
                <b className="lv">{potential.figure.value}</b>
                <span className="ls">{potential.figure.label}</span>
              </div>
            )}
            <p className="lc-t"><b>{potential.title}.</b> {potential.figure && potential.short ? potential.short : potential.text}</p>
            <div className="lc-row">
              <Evidence e={potential.evidence} />
              {potential.href && <Link className="lc-go" href={potential.href}>Ansehen <span aria-hidden="true">→</span></Link>}
            </div>
            <p className="lc-basis x-detail">{potential.basis}</p>
          </>
        ) : gap.gap ? (
          <>
            <div className="lc-fig">
              <b className="lv">{num(gap.gap.missing)}</b>
              <span className="ls">fehlen zum Soll bei {gap.gap.name}</span>
            </div>
            <p className="lc-t"><b>Größter Rückstand.</b> {gap.gap.name}: {num(gap.gap.actual)} von {num(gap.gap.target)} im Zeitraum.</p>
            <div className="lc-row">
              <Evidence e="beleg" />
              <Link className="lc-go" href="/cockpit/tag">Zum Tag <span aria-hidden="true">→</span></Link>
            </div>
            <p className="lc-basis x-detail">Soll: Tagesziele aller vergangenen Arbeitstage im Zeitraum. Gewählt wird die Aufgabe mit dem kleinsten Anteil am Soll.</p>
          </>
        ) : gap.tracked ? (
          <p className="lc-ok"><span aria-hidden="true">✓</span> Alle Aufgaben im Soll.</p>
        ) : (
          <p className="lc-empty">Noch keine Grundlage. Sie entsteht mit deinen Einträgen.</p>
        )}
        {!deep && <PlanHint feature="insights.advanced">Euro-Potenzial deiner ganzen Kette</PlanHint>}
      </section>

      <section className="lc" aria-labelledby="lq-next">
        <h3 className="lq" id="lq-next">Heute tun</h3>
        {steps.length ? (
          <ol className="nx">
            {steps.map((a, i) => (
              <li key={a.id}>
                <Link href={a.href}>
                  <span className="nx-n" aria-hidden="true">{i + 1}</span>
                  <span className="nx-t">
                    <b>{a.title}</b>
                    {a.text && <small>{a.text}</small>}
                  </span>
                  <span className="nx-a" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="lc-ok"><span aria-hidden="true">✓</span> Für heute ist alles erledigt.</p>
        )}
      </section>
    </div>
  );
}

const valueOf = (s: ChainStep) => (s.value == null ? "–" : s.key === "revenue" ? eur(s.value) : num(s.value));

function Conn({ s, deep }: { s: ChainStep; deep: boolean }) {
  const f = (v: number) => (s.key === "revenue" ? eur(v) : pct1(v));
  const cmp = deep && s.rate != null && s.base != null ? (s.rate < s.base * 0.95 ? "dn" : s.rate > s.base * 1.05 ? "up" : "eq") : null;
  return (
    <div className={`chc${cmp ? ` ${cmp}` : ""}`}>
      <span className="chc-ar" aria-hidden="true" />
      <b>{s.rate == null ? "–" : f(s.rate)}</b>
      <small>{s.rateLabel}</small>
      {cmp && s.base != null && (
        <small className="chc-b">
          <span aria-hidden="true">{cmp === "dn" ? "▼" : cmp === "up" ? "▲" : "≈"}</span> üblich {f(s.base)}
        </small>
      )}
    </div>
  );
}

/**
 * Die Leistungskette als Folge von Stufen mit den Quoten dazwischen. deep:
 * Vergleich mit der eigenen üblichen Quote, Markierung des größten Potenzials
 * und die Lücken mit Rechenweg in der Expertenansicht.
 */
export function ChainView({ c, deep, trends }: { c: Chain; deep: boolean; trends?: Partial<Record<StepKey, [number | null, number | null]>> }) {
  const soll = c.activityTarget;
  return (
    <>
      <div className="chain" role="group" aria-label="Leistungskette">
        {c.steps.map((s, i) => {
          const leak = deep && c.leak === s.key;
          const t = trends?.[s.key];
          return (
            <Fragment key={s.key}>
              {i > 0 && <Conn s={s} deep={deep} />}
              <div className={`chs${leak ? " leak" : ""}${s.value == null ? " na" : ""}`}>
                <span className="chs-l">{s.label}</span>
                <b className="chs-v">{valueOf(s)}</b>
                <span className="chs-s">
                  {s.key === "attempts" && soll != null && <span>Soll {num(soll)}</span>}
                  {s.key === "responses" && s.value == null && <span>nicht erfasst</span>}
                  {t && s.value != null && <Trend cur={t[0]} prev={t[1]} />}
                </span>
                {leak && <span className="chs-leak"><span aria-hidden="true">◆</span> Größtes Potenzial</span>}
              </div>
            </Fragment>
          );
        })}
      </div>
      {c.note && <p className="chain-note"><span aria-hidden="true">i</span> {c.note}</p>}
      <div className="x-detail chain-x">
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Stufe</th><th className="num">Wert</th><th>Quote</th><th>Grundlage</th>
                {deep && <th>Üblich (90 Tage davor)</th>}
                {deep && <th>Lücke</th>}
                <th>Quelle</th>
              </tr>
            </thead>
            <tbody>
              {c.steps.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td>
                  <td className="num">{valueOf(s)}</td>
                  <td>{s.rateLabel ? `${s.rateLabel}: ${s.rate == null ? "–" : s.key === "revenue" ? eur(s.rate) : pct1(s.rate)}` : "–"}</td>
                  <td>{s.rateBasis || "–"}</td>
                  {deep && <td>{s.base == null ? "–" : `${s.key === "revenue" ? eur(s.base) : pct1(s.base)} · ${s.baseBasis}`}</td>}
                  {deep && <td className="wrap">{s.gap == null ? "–" : `${s.gapWhy}${s.gapEur != null ? ` ≈ ${eur(s.gapEur)}` : ""}`}</td>}
                  <td>{s.source === "npl" ? "Namensliste" : "Tagesprotokoll"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny muted">
          Kontaktversuche: Zähler deiner Kanal-Aufgaben. Rückmeldungen: Kontakte, die im Zeitraum zum ersten Mal „Im Gespräch“ oder weiter erreicht haben.
          {deep && " Lücke: was bei deiner üblichen Quote aus der Stufe davor geworden wäre, minus was erreicht ist; in Euro über deine übrigen üblichen Quoten. Euro-Beträge sind Vermutungen."}
        </p>
      </div>
      {!deep && <PlanHint feature="insights.advanced">Vergleich mit deinem Schnitt und Euro-Potenzial je Stufe</PlanHint>}
    </>
  );
}

function iconOf(i: SmartInsight): string {
  if (i.tone === "good") return i.kind === "trend" ? "▲" : "✓";
  if (i.tone === "bad") return i.kind === "trend" ? "▼" : "!";
  if (i.tone === "warn") return "!";
  return "→";
}

/** Erkenntnisse untereinander; kompakt die ersten max, der Rest aufklappbar. */
export function InsightList({ items, max }: { items: SmartInsight[]; max?: number }) {
  const [all, setAll] = useState(false);
  const shown = all || max == null ? items : items.slice(0, max);
  return (
    <>
      <ul className="sil">
        {shown.map((i) => (
          <li key={i.id} className={`si t-${i.tone}`}>
            <span className="si-ic" aria-hidden="true">{iconOf(i)}</span>
            <div className="si-b">
              <span className="si-k">{KIND_LABEL[i.kind]}</span>
              <b className="si-t">{i.title}</b>
              <p className="si-x">{i.text}</p>
              <p className="si-basis x-detail">{i.basis}</p>
            </div>
            <div className="si-r">
              <Evidence e={i.evidence} />
              {i.href && (
                <Link className="si-go" href={i.href} aria-label={`${i.title}: ansehen`}>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
      {max != null && items.length > max && (
        <button type="button" className="linkbtn si-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Weniger anzeigen" : `${num(items.length - max)} weitere anzeigen`}
        </button>
      )}
    </>
  );
}
