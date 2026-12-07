import { useSyncExternalStore } from "react";

/**
 * Abfrageparameter der aktuellen Adresse (?plan=plus, ?c=…). In der Vorschau
 * (eine einzige HTML-Datei) gibt es keine Pfade; dort stehen sie im #name,
 * etwa #tarif?plan=plus. Komponenten lesen Parameter deshalb nur hierüber.
 */
export function queryParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  if (process.env.NEXT_PUBLIC_COCKPIT_PREVIEW === "1") {
    const h = window.location.hash;
    const i = h.indexOf("?");
    return new URLSearchParams(i >= 0 ? h.slice(i + 1) : "");
  }
  return new URLSearchParams(window.location.search);
}

/**
 * Entfernt Abfrageparameter aus der Adresse, ohne neu zu laden; etwa ?c=…,
 * nachdem der Kontakt geöffnet ist. Zurück führt dann nicht erneut dorthin.
 */
export function dropQueryParams(...names: string[]) {
  if (typeof window === "undefined") return;
  const { pathname, search, hash } = window.location;
  if (process.env.NEXT_PUBLIC_COCKPIT_PREVIEW === "1") {
    const i = hash.indexOf("?");
    if (i < 0) return;
    const q = new URLSearchParams(hash.slice(i + 1));
    if (!names.some((n) => q.has(n))) return;
    names.forEach((n) => q.delete(n));
    const rest = q.toString();
    window.history.replaceState(window.history.state, "", `${pathname}${search}${hash.slice(0, i)}${rest ? `?${rest}` : ""}`);
    return;
  }
  const q = new URLSearchParams(search);
  if (!names.some((n) => q.has(n))) return;
  names.forEach((n) => q.delete(n));
  const rest = q.toString();
  window.history.replaceState(window.history.state, "", `${pathname}${rest ? `?${rest}` : ""}${hash}`);
}

/** Springt zu einem Abschnitt der Seite, ohne die Adresse zu ändern. */
export function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
}


function subscribeUrl(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener("hashchange", cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener("hashchange", cb);
  };
}

/**
 * Ein Abfrageparameter als Hook. Beim Vorrendern null, im Browser der echte
 * Wert: So stimmen erstes Zeichnen und Server-HTML überein.
 */
export function useQueryParam(name: string): string | null {
  return useSyncExternalStore(subscribeUrl, () => queryParams().get(name), () => null);
}

function subscribeMotion(cb: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** true, wenn das Gerät um weniger Bewegung bittet. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => true);
}
