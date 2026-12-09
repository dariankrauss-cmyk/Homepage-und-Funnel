"use client";

import Link from "next/link";
import { fmtShort, type DateStr } from "@/lib/domain/dates";
import { comparableDates, COMPARE, prevSpanDates, spanDates, spanLabel, SPANS } from "@/lib/domain/periods";
import { useAccess } from "@/lib/plans/client";
import { PLANS } from "@/lib/plans/config";
import { getUpgradePlan, hasFeature, limitState } from "@/lib/plans/entitlements";
import { clampDates, historyFrom } from "@/lib/plans/history";
import { setSpanState, useSpanState } from "@/lib/store/span";
import { LOCK_ICON, upgradeHref } from "./plan/Gate";

/** Der frei gewählte Zeitraum gehört zur erweiterten Analyse. */
const CUSTOM_FEATURE = "analytics.advanced";

/** Gewählter Zeitraum mit allem, was die Seiten daraus brauchen. */
export function useSpan(today: DateStr) {
  const state = useSpanState();
  const access = useAccess();
  // Ohne die Funktion (etwa nach einem Downgrade) gilt wieder die Woche; der gewählte Zeitraum bleibt gemerkt.
  const span = state.span === "custom" && access && !hasFeature(access.ent, CUSTOM_FEATURE) ? "week" : state.span;
  const custom = state.custom;
  const range = custom ?? { from: today, to: today };
  // Verlaufsgrenze des Tarifs: nur Anzeige, gespeichert bleibt alles.
  const from = access ? historyFrom(access.ent, today) : null;
  const all = spanDates(span, today, range);
  const cmp = comparableDates(span, today, range);
  const dates = clampDates(all, from);
  return {
    span,
    range,
    dates,
    /** Ganzer Zeitraum und ganzer Vorzeitraum, ungekürzt: zum Ausrichten Tag für Tag (seriesWithPrev) */
    all,
    prevAll: prevSpanDates(span, today, range),
    /** Verlaufsgrenze des Tarifs, null ohne Grenze */
    from,
    /** Zeitraum bis heute und Vorzeitraum auf gleichem Stand, für faire Trends. */
    cmp: { cur: clampDates(cmp.cur, from), prev: clampDates(cmp.prev, from) },
    vs: COMPARE[span],
    label: spanLabel(span, today, range),
    /** Erster sichtbarer Tag, wenn der Tarif den Zeitraum kürzt */
    clipped: from && all.length && all[0] < from ? from : null,
  };
}

export function SpanPicker({ today }: { today: DateStr }) {
  const { span, range, vs, label, clipped } = useSpan(today);
  const { custom } = useSpanState();
  const access = useAccess();
  const customLocked = access ? !hasFeature(access.ent, CUSTOM_FEATURE) : false;
  const customPlan = getUpgradePlan(CUSTOM_FEATURE);
  const morePlan = access ? limitState(access.ent, "historyDays", 0).upgrade : null;
  return (
    <div className="span-pick">
      <div className="seg" role="group" aria-label="Zeitraum">
        {SPANS.map((sp) => sp.id === "custom" && customLocked ? (
          <Link
            key={sp.id} href={upgradeHref(CUSTOM_FEATURE, customPlan)} className="seg-lock"
            aria-label={`${sp.name}: eigener Zeitraum, in ${customPlan ? PLANS[customPlan].name : "einem höheren Tarif"} enthalten`}
          >
            {LOCK_ICON}
            {sp.name}
          </Link>
        ) : (
          <button
            key={sp.id} type="button" aria-pressed={span === sp.id}
            onClick={() => {
              const week = spanDates("week", today);
              setSpanState(sp.id === "custom" && !custom ? { span: sp.id, custom: { from: week[0], to: today } } : { span: sp.id });
            }}
          >
            {sp.name}
          </button>
        ))}
      </div>
      {span === "custom" && (
        <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <input
            type="date" aria-label="Von" value={range.from} style={{ width: "auto" }}
            onChange={(e) => e.target.value && setSpanState({ custom: { ...range, from: e.target.value } })}
          />
          <span className="muted">bis</span>
          <input
            type="date" aria-label="Bis" value={range.to} style={{ width: "auto" }}
            onChange={(e) => e.target.value && setSpanState({ custom: { ...range, to: e.target.value } })}
          />
        </span>
      )}
      <span className="tiny muted">{label} · {vs.long}</span>
      {clipped && (
        <span className="tiny hist-note">
          Dein Tarif zeigt Daten ab {fmtShort(clipped)}. Älteres bleibt gespeichert.
          {morePlan && <> <Link href={upgradeHref(null, morePlan)}>Mehr Verlauf</Link></>}
        </span>
      )}
    </div>
  );
}
