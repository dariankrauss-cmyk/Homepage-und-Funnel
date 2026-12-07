"use client";

import { useSyncExternalStore } from "react";

/**
 * Kleine Einstellung im Gerätespeicher, die alle Komponenten live sehen.
 * Andere Tabs bekommen Änderungen über das storage-Ereignis mit.
 * Scheitert das Speichern, gilt der Wert für diese Sitzung weiter.
 */
export interface Setting<T> {
  get(): T;
  set(next: T | ((cur: T) => T)): T;
  subscribe(cb: () => void): () => void;
  use(): T;
  /** Nur für Tests: vergisst den zwischengespeicherten Wert. */
  reset(): void;
  /** Liest neu aus dem Speicher und benachrichtigt alle (nach Import). */
  reload(): void;
}

export function createSetting<T>(
  key: string,
  normalize: (raw: unknown) => T,
  fallback: T,
  /** Was gespeichert wird; Standard: der Wert selbst. */
  serialize: (value: T) => unknown = (v) => v,
): Setting<T> {
  const listeners = new Set<() => void>();
  let cache: { value: T } | null = null;

  const read = (): T => {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : normalize(JSON.parse(raw));
    } catch {
      return fallback;
    }
  };

  const get = (): T => {
    if (typeof window === "undefined") return fallback;
    if (!cache) cache = { value: read() };
    return cache.value;
  };

  const emit = () => listeners.forEach((l) => l());

  const set = (next: T | ((cur: T) => T)): T => {
    const value = normalize(typeof next === "function" ? (next as (cur: T) => T)(get()) : next);
    cache = { value };
    try {
      localStorage.setItem(key, JSON.stringify(serialize(value)));
    } catch {
      /* Ohne Speicher gilt die Einstellung nur bis zum Neuladen. */
    }
    emit();
    return value;
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== key && e.key !== null) return;
    cache = null;
    emit();
  };

  const subscribe = (cb: () => void) => {
    listeners.add(cb);
    if (listeners.size === 1) window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      if (listeners.size === 0) window.removeEventListener("storage", onStorage);
    };
  };

  return {
    get,
    set,
    subscribe,
    use: () => useSyncExternalStore(subscribe, get, () => fallback),
    reset: () => {
      cache = null;
    },
    reload: () => {
      cache = null;
      emit();
    },
  };
}
