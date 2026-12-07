"use client";

/**
 * Darstellung auf diesem Gerät: Farbwelt, Modus, Schriftgröße, Dichte.
 *
 * Gespeichert wird neben der Auswahl auch das fertige CSS. So kann das kleine
 * Skript im <head> (LOOK_SCRIPT) die Farben vor dem ersten Zeichnen setzen,
 * ohne selbst Farben zu rechnen. Nichts blitzt auf, auch nicht im Dunkelmodus.
 */
import { useSyncExternalStore } from "react";
import { createSetting } from "../store/setting";
import { DEFAULT_LOOK, DENSITIES, lookVars, normalizeLook, type Look, type Mode, type Vars } from "./themes";

import { LOOK_KEY, OLD_THEME_KEY } from "./look-script";

export { LOOK_KEY, LOOK_SCRIPT, OLD_THEME_KEY } from "./look-script";
/** Steigt, wenn sich die Ableitung der Farben ändert; dann wird neu gerechnet. */
export const LOOK_VERSION = 1;

interface Stored extends Look {
  v: number;
  css: string;
}

const block = (sel: string, vars: Vars) =>
  `${sel}{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/** Das CSS einer Darstellung. Höhere Spezifität als globals.css, Reihenfolge egal. */
export function lookCss(look: Look): string {
  const { light, dark } = lookVars(look);
  const d = DENSITIES.find((x) => x.id === look.density)?.v ?? 1;
  const base = { ...light, "--fs": String(look.scale), "--d": String(d) };
  return [
    block(":root:root:root", base),
    block(":root:root:root[data-theme=dark]", dark),
    `@media (prefers-color-scheme: dark){${block(":root:root:root:not([data-theme=light])", dark)}}`,
  ].join("");
}

function migrate(raw: unknown): Look {
  if (raw && typeof raw === "object") return normalizeLook(raw);
  try {
    const old = localStorage.getItem(OLD_THEME_KEY);
    if (old === "light" || old === "dark") return { ...DEFAULT_LOOK, mode: old };
  } catch {
    /* kein Speicher */
  }
  return DEFAULT_LOOK;
}

const setting = createSetting<Look>(
  LOOK_KEY,
  (raw) => normalizeLook(raw),
  DEFAULT_LOOK,
  (look): Stored => ({ ...look, v: LOOK_VERSION, css: lookCss(look) }),
);

export const getLook = setting.get;
export const useLook = setting.use;
export const subscribeLook = setting.subscribe;

/** Speichert die Darstellung samt fertigem CSS und wendet sie sofort an. */
export function saveLook(next: Look | ((cur: Look) => Look)): Look {
  const look = setting.set(next);
  applyLook(look);
  return look;
}

export function applyLook(look: Look, css = lookCss(look)) {
  const root = document.documentElement;
  if (look.mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", look.mode);
  root.setAttribute("data-density", look.density);
  let el = document.getElementById("look-vars") as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = "look-vars";
    document.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
  const meta = document.querySelector('meta[name="theme-color"]:not([media])') as HTMLMetaElement | null;
  const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
  if (bg) {
    const m = meta ?? Object.assign(document.createElement("meta"), { name: "theme-color" });
    m.content = bg;
    if (!meta) document.head.appendChild(m);
  }
}

/**
 * Beim Start einmal aufrufen: übernimmt die alte Hell/Dunkel-Wahl und rechnet
 * das CSS neu, wenn es von einer älteren Fassung stammt.
 */
export function initLook() {
  let raw: unknown = null;
  try {
    const s = localStorage.getItem(LOOK_KEY);
    raw = s ? JSON.parse(s) : null;
  } catch {
    raw = null;
  }
  const stored = raw as Partial<Stored> | null;
  if (!stored || stored.v !== LOOK_VERSION || typeof stored.css !== "string") saveLook(migrate(raw));
  else applyLook(getLook(), stored.css);
}

/** Nach einem Import: neu lesen und anwenden. */
export function reloadLook() {
  setting.reload();
  initLook();
}

/** Tatsächlich sichtbarer Modus (bei "system" nach Gerät). */
export function effectiveMode(look: Look): Mode {
  if (look.mode !== "system") return look.mode;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Schalter in der Kopfzeile: wechselt zwischen hell und dunkel. */
export function toggleMode() {
  saveLook((cur) => ({ ...cur, mode: effectiveMode(cur) === "dark" ? "light" : "dark" }));
}

function subscribeScheme(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  const off = subscribeLook(cb);
  return () => {
    mq.removeEventListener("change", cb);
    off();
  };
}

/** Sichtbarer Modus als Hook; folgt Gerät und Auswahl. Auf dem Server "light". */
export function useEffectiveMode(): Mode {
  return useSyncExternalStore(subscribeScheme, () => effectiveMode(getLook()), () => "light");
}
