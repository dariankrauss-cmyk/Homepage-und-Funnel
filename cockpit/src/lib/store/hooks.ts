"use client";

import { useSyncExternalStore } from "react";
import { todayStr, type DateStr } from "../domain/dates";
import type { Ledger } from "../domain/performance";
import { getServerSnapshot, getSnapshot, subscribe, type StoreSnapshot } from "./local";

/** Der Gerätestand. null beim Rendern auf dem Server und vor dem Laden. */
export function useStore(): StoreSnapshot | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Messwerte für die Rechnungen, mit den eigenen Namen der Abschlussfelder. */
export function ledgerOf(s: StoreSnapshot): Ledger {
  return { versions: s.state.data.versions, days: s.state.data.days, closing: s.state.data.closing };
}

function subscribeClock(onChange: () => void) {
  const id = window.setInterval(onChange, 30_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** Heutiges Datum, springt um Mitternacht weiter. null auf dem Server. */
export function useToday(): DateStr | null {
  return useSyncExternalStore(subscribeClock, () => todayStr(), () => null);
}
