/**
 * Schlüssel und Kopfzeilen-Skript der Darstellung. Bewusst ohne "use client":
 * Das Wurzel-Layout (Server-Komponente) bettet LOOK_SCRIPT als Text ein.
 */

export const LOOK_KEY = "cockpit-look";
/** Frühere Fassung: nur "light" oder "dark". Wird beim ersten Lesen übernommen. */
export const OLD_THEME_KEY = "cockpit-theme";

/**
 * Läuft im <head> vor dem ersten Zeichnen. Bewusst ohne Abhängigkeiten und
 * defensiv: Nur erwartete Werte werden übernommen, CSS ohne spitze Klammern,
 * Backslashes, url() und @import, und es landet als Text im style-Element.
 */
export const LOOK_SCRIPT = `try{var d=document.documentElement,r=localStorage.getItem(${JSON.stringify(LOOK_KEY)}),o=r?JSON.parse(r):null;if(o&&typeof o==="object"){if(o.mode==="light"||o.mode==="dark")d.setAttribute("data-theme",o.mode);if(o.density==="compact"||o.density==="normal"||o.density==="airy")d.setAttribute("data-density",o.density);var c=o.css;if(typeof c==="string"&&c.length<24000&&!/[<>\\\\]|url\\(|@import/i.test(c)){var s=document.createElement("style");s.id="look-vars";s.textContent=c;document.head.appendChild(s)}}else{var t=localStorage.getItem(${JSON.stringify(OLD_THEME_KEY)});if(t==="light"||t==="dark")d.setAttribute("data-theme",t)}}catch(e){}`;
