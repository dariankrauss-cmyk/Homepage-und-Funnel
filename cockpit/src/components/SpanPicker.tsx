"use client";

import type { DateStr } from "@/lib/domain/dates";
import { comparableDates, COMPARE, spanDates, spanLabel, SPANS } from "@/lib/domain/periods";
import { setSpanState, useSpanState } from "@/lib/store/span";

/** Gewählter Zeitraum mit allem, was die Seiten daraus brauchen. */
export function useSpan(today: DateStr) {
  const { span, custom } = useSpanState();
  const range = custom ?? { from: today, to: today };
  return {
    span,
    range,
    dates: spanDates(span, today, range),
    /** Zeitraum bis heute und Vorzeitraum auf gleichem Stand, für faire Trends. */
    cmp: comparableDates(span, today, range),
    vs: COMPARE[span],
    label: spanLabel(span, today, range),
  };
}

export function SpanPicker({ today }: { today: DateStr }) {
  const { span, range, vs, label } = useSpan(today);
  const { custom } = useSpanState();
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "16px 0 12px" }}>
      <div className="seg" role="group" aria-label="Zeitraum">
        {SPANS.map((sp) => (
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
    </div>
  );
}
