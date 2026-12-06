"use client";

import { useSyncExternalStore } from "react";
import type { DateStr } from "../domain/dates";

/** Der in der Tagesplanung gewählte Tag. null = heute. */
let selected: DateStr | null = null;
const listeners = new Set<() => void>();

export function selectDay(d: DateStr | null) {
  selected = d;
  for (const l of listeners) l();
}

export function useSelectedDay(): DateStr | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => selected,
    () => null,
  );
}
