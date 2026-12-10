"use client";

/**
 * Hochrechnung der Monatsziele. Dieselbe Darstellung als Dashboard-Kachel und
 * auf der Ziele-Seite; dort ausführlich mit der Rechnung je Ziel.
 */
import { fmtShort } from "@/lib/domain/dates";
import { eur, num } from "@/lib/domain/format";
import { fmtPerDay, type Forecast } from "@/lib/domain/intelligence";

export const FORECAST_METHOD = "Hochrechnung: bisheriges Ergebnis geteilt durch die vergangenen Tage, mal Tage im Monat.";

export function ForecastRows({ f, detailed = false }: { f: Forecast[]; detailed?: boolean }) {
  return (
    <div className="cb fc">
      {f.map((x) => {
        const fmt = x.key === "revenue" ? eur : num;
        return (
          <div key={x.key} className="fc-r" title={detailed ? undefined : x.def}>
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
                : ` · nötig ${fmtPerDay(x.key, x.perDayNeeded, true)} pro Tag`}
            </div>
            {detailed && <p className="fc-def x-detail">{x.def}</p>}
          </div>
        );
      })}
      <p className="tiny muted x-detail" style={{ margin: 0 }}>
        {FORECAST_METHOD}
        {detailed && " Der Strich im Balken zeigt die Hochrechnung, die Füllung den Stand heute."}
      </p>
    </div>
  );
}

/** Beispielansicht für den gesperrten Zustand, mit erfundenen Zahlen. */
export function ForecastDemo() {
  const rows = [
    { label: "Termine", fill: 55, mark: 92, ok: true },
    { label: "Umsatz", fill: 38, mark: 71, ok: false },
  ];
  return (
    <div className="fc" style={{ width: "100%" }}>
      {rows.map((r) => (
        <div key={r.label} className="fc-r">
          <div className="fc-h">
            <b>{r.label}</b>
            <span className={`pill ${r.ok ? "g" : "w"}`}>{r.ok ? "auf Kurs" : "hinter Plan"}</span>
          </div>
          <div className="fc-bar">
            <i style={{ width: `${r.fill}%` }} />
            <em style={{ left: `${r.mark}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
