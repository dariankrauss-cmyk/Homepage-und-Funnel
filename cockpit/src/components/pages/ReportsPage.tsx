"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, Empty } from "@/components/ui";
import { LOCK_ICON, Locked, upgradeHref, useFeature } from "@/components/plan/Gate";
import { briefing, daysCsv, report, toCsv, type Report, type ReportKind } from "@/lib/domain/briefing";
import { addDays, fmtLong, fmtShort, parseDate, ymd, type DateStr } from "@/lib/domain/dates";
import { eur, num, pct } from "@/lib/domain/format";
import { fmtPerDay, forecastMonth } from "@/lib/domain/intelligence";
import { saveText } from "@/lib/download";
import { historyFrom } from "@/lib/plans/history";
import { useAccess } from "@/lib/plans/client";
import { ledgerOf, useStore, useToday } from "@/lib/store/hooks";
import { useBrand } from "@/lib/design/brand";
import { getUpgradePlan, hasFeature } from "@/lib/plans/entitlements";
import { PLANS } from "@/lib/plans/config";
import { BRAND } from "@/lib/brand";
import { Skeleton } from "../Skeleton";
import { useQueryParam } from "@/lib/url";

function DailyBriefing({ b }: { b: ReturnType<typeof briefing> }) {
  return (
    <div className="brief-full">
      <section className="card" aria-labelledby="bf-p">
        <div className="ch"><h2 id="bf-p">Deine drei Prioritäten</h2><div className="sub">{fmtLong(b.date)}</div></div>
        {b.priorities.length ? (
          <ol className="prio big">
            {b.priorities.map((x) => <li key={x.id}><Link href={x.href}><b>{x.title}</b><span>{x.why}</span></Link></li>)}
          </ol>
        ) : <Empty title="Alles erledigt">Für heute gibt es nichts Dringendes.</Empty>}
      </section>
      <div className="grid g2 mt">
        <Card title="Aufgaben heute" sub={b.openTasks.length ? `${b.openTasks.length} offen` : "alles erledigt"}>
          {b.openTasks.length ? (
            <ul className="simple">
              {b.openTasks.map((t) => <li key={t.id}><span>{t.name}</span><small>{t.unit || "offen"}</small></li>)}
            </ul>
          ) : <Empty title="Erledigt">Alle Tagesziele erreicht oder Ruhetag.</Empty>}
        </Card>
        <Card title="Fällige Wiedervorlagen" sub={b.overdue ? `${b.overdue} überfällig` : "nichts überfällig"}>
          {b.followUps.length ? (
            <ul className="simple">
              {b.followUps.map((c) => <li key={c.id}><Link href={`/cockpit/npl?c=${encodeURIComponent(c.id)}`}>{c.name}</Link><small>{c.followUp < b.date ? `seit ${fmtShort(c.followUp)}` : "heute"}</small></li>)}
            </ul>
          ) : <Empty title="Keine fällig">Neue Wiedervorlagen setzt du in der Namensliste.</Empty>}
        </Card>
        <Card title="Wichtige Kontakte" sub="nach Priorität, Fälligkeit und Stillstand">
          {b.keyContacts.length ? (
            <ul className="simple">
              {b.keyContacts.map(({ c, reason }) => <li key={c.id}><Link href={`/cockpit/npl?c=${encodeURIComponent(c.id)}`}>{c.name}</Link><small>{reason}</small></li>)}
            </ul>
          ) : <Empty title="Noch keine Kontakte">Lege in der Namensliste die ersten Namen an.</Empty>}
        </Card>
        <Card title="Offene Ziele" sub="Monat, beim jetzigen Tempo">
          {b.goals.length ? (
            <ul className="simple">
              {b.goals.map((g) => {
                const f = g.key === "revenue" ? eur : num;
                return <li key={g.key}><span>{g.label}: {f(g.actual)} von {f(g.goal)}</span><small className={g.onTrack ? "ok" : "warn"}>{g.onTrack ? "auf Kurs" : `${fmtPerDay(g.key, g.perDayNeeded, true)} pro Tag nötig`}</small></li>;
              })}
            </ul>
          ) : <Empty title="Keine Monatsziele"><Link className="btn sec sm" href="/cockpit/ziele">Ziele setzen</Link></Empty>}
        </Card>
      </div>
      <Card title="Aktuelle Leistung und Empfehlungen" className="mt">
        <div className="cb">
          <div className="brief-nums">
            <div><span>Heute</span><b>{pct(b.perfToday)}</b></div>
            <div><span>Woche</span><b>{pct(b.perfWeek)}</b></div>
            <div><span>Performance-Score</span><b>{b.scores.performance.value ?? "–"}</b></div>
            <div><span>Disziplin</span><b>{b.scores.discipline.value ?? "–"}</b></div>
          </div>
          {b.recommendations.length ? (
            <ul className="recs">{b.recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
          ) : <p className="tiny muted">Keine Empfehlungen: Es fehlt nichts Auffälliges.</p>}
        </div>
      </Card>
    </div>
  );
}

function ReportView({ r, advanced, deep }: { r: Report; advanced: ReturnType<typeof forecastMonth> | null; deep: boolean }) {
  return (
    <article className="report print-area" aria-labelledby="rp-t">
      <header className="report-h">
        <ReportBrand />
        <div>
          <h2 id="rp-t">{r.title}</h2>
          <p className="tiny muted">{r.range} · {r.days} Tage mit Daten · Vergleich mit dem Vorzeitraum auf gleichem Stand</p>
        </div>
      </header>
      <dl className="rp-lines">
        {r.lines.map((l) => (
          <div key={l.label}>
            <dt>{l.label}</dt>
            <dd>
              <b>{l.cur}</b>
              <span className="muted"> statt {l.prev}</span>
              {l.change != null && <span className={`trend ${Math.abs(l.change) < 0.005 ? "fl" : l.change > 0 ? "up" : "dn"}`}> {l.change > 0 ? "▲" : l.change < 0 ? "▼" : "→"} {num(Math.abs(Math.round(l.change * 100)))} %</span>}
            </dd>
          </div>
        ))}
      </dl>
      {deep ? (
        <div className="rp-swot">
          <section><h3>Stärken</h3>{r.strengths.length ? <ul>{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="tiny muted">Keine deutlichen Stärken in diesem Zeitraum.</p>}</section>
          <section><h3>Schwächen</h3>{r.weaknesses.length ? <ul>{r.weaknesses.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="tiny muted">Keine deutlichen Schwächen.</p>}</section>
          <section><h3>Potenzial</h3>{r.potential.length ? <ul>{r.potential.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="tiny muted">Zu wenig Daten für eine Rechnung.</p>}</section>
        </div>
      ) : (
        <div className="no-print"><Locked feature="insights.advanced" compact title="Stärken, Schwächen, Potenzial"><span /></Locked></div>
      )}
      {r.records.length > 0 && (
        <section className="rp-rec">
          <h3>Rekorde in diesem Zeitraum</h3>
          <ul>{r.records.map((x) => <li key={x.id}>{x.label}: <b>{x.value}</b> ({x.when})</li>)}</ul>
        </section>
      )}
      {advanced && advanced.length > 0 && (
        <section className="rp-rec">
          <h3>Prognose Monatsziele</h3>
          <ul>{advanced.map((f) => { const fm = f.key === "revenue" ? eur : num; return <li key={f.key}>{f.label}: {fm(f.actual)} von {fm(f.goal)}, Hochrechnung {fm(Math.round(f.projected))} ({f.onTrack ? "auf Kurs" : "hinter Plan"})</li>; })}</ul>
        </section>
      )}
      <footer className="rp-f tiny muted">Erstellt am {new Date().toLocaleDateString("de-DE")} · Alle Werte aus deinen eigenen Einträgen.</footer>
    </article>
  );
}

function ReportBrand() {
  const brand = useBrand();
  const access = useAccess();
  const own = access && hasFeature(access.ent, "branding.custom") && (brand.name || brand.logo);
  return (
    <div className="rp-brand">
      {own && brand.logo && <img src={brand.logo} alt="" width={36} height={36} />}
      <span>{own && brand.name ? brand.name : BRAND.name}</span>
    </div>
  );
}

export default function ReportsPage() {
  const s = useStore();
  const today = useToday();
  const access = useAccess();
  const pdf = useFeature("reports.pdf");
  const deep = useFeature("insights.advanced");
  const adv = useFeature("reports.advanced");
  const pdfPlan = getUpgradePlan("reports.pdf");
  const asked = useQueryParam("r");
  const [picked, setKind] = useState<ReportKind | null>(null);
  const kind: ReportKind = picked ?? (asked === "month" ? "month" : "week");
  const [anchor, setAnchor] = useState<DateStr | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const L = s ? ledgerOf(s) : null;
  const base = anchor ?? today;
  const rep = useMemo(() => (s && L && today && base ? report(L, s.state.data.contacts, s.state.data.goals, kind, base, today) : null), [s, L, today, base, kind]);
  const b = useMemo(() => (s && L && today ? briefing(L, s.state.data.contacts, s.state.data.goals, today) : null), [s, L, today]);
  if (!s || !L || !today || !rep || !b || !access) return <Skeleton />;
  const from = historyFrom(access.ent, today);
  const step = (dir: -1 | 1) => {
    const d = parseDate(base!);
    const next = kind === "week" ? addDays(base!, dir * 7) : ymd(d.getFullYear(), d.getMonth() + dir, 1);
    setAnchor(next > today ? today : next);
  };
  const prevBlocked = from != null && rep.dates[0] <= from;
  const nextBlocked = rep.dates[rep.dates.length - 1] >= today;

  const csv = async () => {
    const r = await saveText(`cockpit-${kind === "week" ? "woche" : "monat"}-${rep.dates[0]}.csv`, toCsv(daysCsv(L, rep.dates.filter((d) => d <= today))), "text/csv");
    setMsg(r === "copied" ? "In der Vorschau in die Zwischenablage kopiert." : r === "saved" ? "CSV gespeichert." : "Export nicht möglich.");
  };

  return (
    <>
      <Locked feature="insights.basic" title="Tagesbriefing">
        <DailyBriefing b={b} />
      </Locked>

      <div className="rp-bar no-print">
        <div className="seg" role="group" aria-label="Bericht">
          <button type="button" aria-pressed={kind === "week"} onClick={() => { setKind("week"); setAnchor(null); }}>Wochenbericht</button>
          <button type="button" aria-pressed={kind === "month"} onClick={() => { setKind("month"); setAnchor(null); }}>Monatsbericht</button>
        </div>
        <div className="qact">
          <button type="button" className="btn sec sm" aria-label="Vorheriger Zeitraum" disabled={prevBlocked} onClick={() => step(-1)}>‹</button>
          <span className="tiny">{rep.range.split(" · ")[0]}</span>
          <button type="button" className="btn sec sm" aria-label="Nächster Zeitraum" disabled={nextBlocked} onClick={() => step(1)}>›</button>
        </div>
        <div className="qact" style={{ marginLeft: "auto" }}>
          <button type="button" className="btn sec sm" onClick={csv}>CSV exportieren</button>
          {pdf ? (
            <button type="button" className="btn sm" onClick={() => window.print()}>Als PDF speichern</button>
          ) : (
            <Link className="btn sec sm" href={upgradeHref("reports.pdf", pdfPlan)}>{LOCK_ICON}PDF{pdfPlan ? ` mit ${PLANS[pdfPlan].name}` : ""}</Link>
          )}
        </div>
      </div>
      {prevBlocked && from && <p className="tiny muted no-print">Dein Tarif zeigt Berichte ab {fmtShort(from)}. Ältere Einträge bleiben gespeichert.</p>}
      {msg && <p className="tiny no-print" role="status">{msg}</p>}
      <ReportView r={rep} deep={Boolean(deep)} advanced={adv ? forecastMonth(L, s.state.data.goals, today) : null} />
    </>
  );
}
