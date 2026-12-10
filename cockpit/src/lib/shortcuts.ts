/** Tastenkürzel: eine Liste für Hilfe, Einstellungen und Befehlspalette. */

export interface Shortcut {
  /** Tasten nacheinander (Folge) */
  keys: string[];
  text: string;
  /** Ziel bei Navigationskürzeln */
  href?: string;
  /** Kennung bei Aktionen */
  action?: "palette" | "help" | "theme" | "contact" | "view";
}

export const GO: Shortcut[] = [
  { keys: ["G", "D"], text: "Dashboard", href: "/cockpit" },
  { keys: ["G", "T"], text: "Tagesplanung", href: "/cockpit/tag" },
  { keys: ["G", "N"], text: "Namensliste", href: "/cockpit/npl" },
  { keys: ["G", "A"], text: "Analyse", href: "/cockpit/auswertung" },
  { keys: ["G", "B"], text: "Berichte", href: "/cockpit/berichte" },
  { keys: ["G", "Z"], text: "Ziele", href: "/cockpit/ziele" },
  { keys: ["G", "E"], text: "Einstellungen", href: "/cockpit/einstellungen" },
];

export const SHORTCUTS: Shortcut[] = [
  { keys: ["Strg", "K"], text: "Befehlspalette öffnen (am Mac ⌘ K)", action: "palette" },
  { keys: ["/"], text: "Befehlspalette öffnen", action: "palette" },
  { keys: ["N"], text: "Neuen Kontakt anlegen", action: "contact" },
  { keys: ["Umschalt", "D"], text: "Hell und dunkel wechseln", action: "theme" },
  { keys: ["E"], text: "Kompakt- oder Expertenansicht", action: "view" },
  { keys: ["?"], text: "Diese Übersicht", action: "help" },
  ...GO.map((g) => ({ ...g, text: `Gehe zu: ${g.text}` })),
];

/** true, wenn gerade in ein Feld getippt wird; dann greifen keine Kürzel. */
export function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}
