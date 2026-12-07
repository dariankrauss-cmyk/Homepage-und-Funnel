"use client";

import { useSyncExternalStore } from "react";
import type { CustomRange, Span } from "../domain/periods";

export interface SpanState {
  span: Span;
  /** Nur für span "custom": frei gewählter Zeitraum. */
  custom: CustomRange | null;
}

/**
 * Der gewählte Zeitraum gilt für Dashboard und Auswertung gemeinsam und bleibt
 * erhalten, solange der Tab offen ist.
 */
let state: SpanState = { span: "week", custom: null };
const listeners = new Set<() => void>();

export function setSpanState(patch: Partial<SpanState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export function useSpanState(): SpanState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}
