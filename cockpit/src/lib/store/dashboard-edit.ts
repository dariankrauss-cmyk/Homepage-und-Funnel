"use client";

import { useSyncExternalStore } from "react";

/**
 * Wunsch, das Dashboard im Bearbeitungsmodus zu öffnen: aus dem
 * Schnellzugriff oder den Einstellungen, auch von einer anderen Seite aus.
 * Das Dashboard nimmt ihn an, sobald es zu sehen ist, und löscht ihn dann.
 */
let asked = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export function requestDashboardEdit() {
  asked = true;
  emit();
}

export function clearDashboardEdit() {
  if (!asked) return;
  asked = false;
  emit();
}

export function useDashboardEditRequest(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => asked,
    () => false,
  );
}
