"use client";

import { useSyncExternalStore } from "react";
import { NO_FILTER, type ContactFilter } from "../domain/contacts";

export type NplView = "table" | "kanban";

export interface NplUi extends ContactFilter {
  view: NplView;
}

/**
 * Filter und Ansicht der Namensliste. Bleiben erhalten, solange der Tab offen
 * ist, auch wenn du zwischendurch eine andere Seite öffnest.
 */
let ui: NplUi = { ...NO_FILTER, view: "table" };
const listeners = new Set<() => void>();

export function setNplUi(patch: Partial<NplUi>) {
  ui = { ...ui, ...patch };
  for (const l of listeners) l();
}

export function resetNplFilter() {
  setNplUi({ ...NO_FILTER });
}

export function useNplUi(): NplUi {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ui,
    () => ui,
  );
}
