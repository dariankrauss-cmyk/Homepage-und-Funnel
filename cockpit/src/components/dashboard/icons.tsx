/**
 * Symbole der Widgets, der Felder in „Sonstiges“ und des Bearbeitungsmodus.
 * Linien in currentColor, damit Farbwelten und hell/dunkel greifen. Alle
 * Symbole sind Schmuck (aria-hidden); die Bedeutung steht immer auch als Text
 * oder im Namen der Schaltfläche.
 */
import type { ReactElement } from "react";
import type { WidgetIcon } from "@/lib/dashboard/tiles";
import type { MiscIcon } from "@/lib/domain/misc";

const S = { stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };

function Svg({ children, size = 20 }: { children: ReactElement | ReactElement[]; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">{children}</svg>;
}

const WIDGET: Record<WidgetIcon, ReactElement> = {
  compass: <><circle cx="10" cy="10" r="7.4" {...S} /><path d="M12.9 7.1 11.2 11.2 7.1 12.9 8.8 8.8Z" {...S} /></>,
  bell: <><path d="M5.2 13.6V9.2a4.8 4.8 0 0 1 9.6 0v4.4l1.4 1.6H3.8Z" {...S} /><path d="M8.3 17.2a1.9 1.9 0 0 0 3.4 0" {...S} /></>,
  trend: <><path d="M3 14.6 7.4 10.2l3 3L17 6.6" {...S} /><path d="M12.8 6.6H17v4.2" {...S} /></>,
  chain: <><path d="M3 3.8h14l-5.4 6.6v4.8l-3.2 1.6v-6.4Z" {...S} /></>,
  bulb: <><path d="M7.4 14.2c0-2-2.6-3.1-2.6-6a5.2 5.2 0 0 1 10.4 0c0 2.9-2.6 4-2.6 6Z" {...S} /><path d="M7.8 17h4.4" {...S} /></>,
  calendar: <><rect x="3" y="4" width="14" height="13" rx="2.4" {...S} /><path d="M3 8h14M7 2.6v2.6M13 2.6v2.6" {...S} /><path d="M6.6 11.4h.01M10 11.4h.01M13.4 11.4h.01M6.6 14.2h.01M10 14.2h.01" {...S} strokeWidth={2.2} /></>,
  spark: <><path d="M10 2.6c.6 3.8 1.6 4.8 5.4 5.4-3.8.6-4.8 1.6-5.4 5.4-.6-3.8-1.6-4.8-5.4-5.4 3.8-.6 4.8-1.6 5.4-5.4Z" {...S} /><path d="M15.4 13.2c.3 1.6.7 2 2.2 2.2-1.5.3-1.9.7-2.2 2.2-.3-1.5-.7-1.9-2.2-2.2 1.5-.2 1.9-.6 2.2-2.2Z" {...S} strokeWidth={1.3} /></>,
  gauge: <><path d="M3.4 14.4a7 7 0 1 1 13.2 0" {...S} /><path d="M10 12.4 13.2 7.8" {...S} /><circle cx="10" cy="12.6" r="1.2" {...S} /></>,
  sun: <><circle cx="10" cy="10" r="3.4" {...S} /><path d="M10 2.4v1.8M10 15.8v1.8M2.4 10h1.8M15.8 10h1.8M4.6 4.6l1.3 1.3M14.1 14.1l1.3 1.3M4.6 15.4l1.3-1.3M14.1 5.9l1.3-1.3" {...S} /></>,
  target: <><circle cx="10" cy="10" r="7.2" {...S} /><circle cx="10" cy="10" r="4.2" {...S} /><circle cx="10" cy="10" r="1.2" {...S} /></>,
  pulse: <><path d="M2.6 10.4h3.2l1.8-4.6 3.2 9 2-5.6h4.6" {...S} /></>,
  trophy: <><path d="M6.4 3.6h7.2v4.2a3.6 3.6 0 0 1-7.2 0Z" {...S} /><path d="M6.4 5.2H4a2.4 2.4 0 0 0 2.6 3M13.6 5.2H16a2.4 2.4 0 0 1-2.6 3M10 11.4v3M7 16.6h6" {...S} /></>,
  ring: <><circle cx="10" cy="10" r="7" {...S} opacity={0.35} /><path d="M10 3a7 7 0 0 1 6.6 9.4" {...S} strokeWidth={2.4} /></>,
  flag: <><path d="M5 17.4V3" {...S} /><path d="M5 3.6h9.4l-2 3.4 2 3.4H5" {...S} /></>,
  medal: <><path d="M7 2.8 8.8 7M13 2.8 11.2 7" {...S} /><circle cx="10" cy="11.8" r="4.6" {...S} /><path d="m10 9.6.7 1.4 1.5.2-1.1 1 .3 1.5-1.4-.7-1.4.7.3-1.5-1.1-1 1.5-.2Z" {...S} strokeWidth={1.1} /></>,
  bars: <><path d="M3 16.8h14" {...S} /><path d="M5.6 16.8v-5M10 16.8V7.4M14.4 16.8v-7" {...S} strokeWidth={2.4} /><path d="M3.4 5.2h13.2" {...S} strokeDasharray="1.6 2" /></>,
  radar: <><path d="M10 2.6 17 7.7l-2.7 8.2H5.7L3 7.7Z" {...S} /><path d="M10 6.4l3.4 2.6-1.4 4.2H8.2L6.8 9Z" {...S} opacity={0.6} /></>,
  star: <><path d="m10 2.8 2.2 4.6 5 .6-3.7 3.5 1 5L10 14l-4.5 2.5 1-5L2.8 8l5-.6Z" {...S} /></>,
};

const MISC: Record<MiscIcon, ReactElement> = {
  heart: <><path d="M10 16.6S3 12.4 3 7.6a3.6 3.6 0 0 1 7-1.2 3.6 3.6 0 0 1 7 1.2c0 4.8-7 9-7 9Z" {...S} /></>,
  family: <><circle cx="6.4" cy="5.4" r="2" {...S} /><circle cx="13.6" cy="5.4" r="2" {...S} /><circle cx="10" cy="11" r="1.6" {...S} /><path d="M3.2 13.4c0-2.6 1.4-4.4 3.2-4.4M16.8 13.4c0-2.6-1.4-4.4-3.2-4.4M7.4 17c0-1.8 1.2-3 2.6-3s2.6 1.2 2.6 3" {...S} /></>,
  money: <><rect x="2.6" y="5.4" width="14.8" height="9.2" rx="2" {...S} /><circle cx="10" cy="10" r="2.2" {...S} /><path d="M5.4 8v4M14.6 8v4" {...S} /></>,
  sport: <><path d="M6.2 10h7.6" {...S} /><rect x="3" y="6.6" width="3.2" height="6.8" rx="1.2" {...S} /><rect x="13.8" y="6.6" width="3.2" height="6.8" rx="1.2" {...S} /><path d="M1.8 10h1.2M17 10h1.2" {...S} /></>,
  learn: <><path d="M10 5.6C8.4 4.2 5.8 3.8 3 4.2v11c2.8-.4 5.4 0 7 1.4 1.6-1.4 4.2-1.8 7-1.4v-11c-2.8-.4-5.4 0-7 1.4Z" {...S} /><path d="M10 5.6v11" {...S} /></>,
  friends: <><circle cx="7.4" cy="6.6" r="2.6" {...S} /><path d="M2.6 16.2c0-2.8 2-4.8 4.8-4.8s4.8 2 4.8 4.8" {...S} /><path d="M12.6 4.4a2.4 2.4 0 1 1 1 4.6M14.4 11.6c1.8.4 3 2.2 3 4.6" {...S} /></>,
  travel: <><path d="M17.2 3.2c-.8-.8-2.2-.6-3.2.4L11.4 6.2 4.6 4.4 3.2 5.8l5.4 3.4-2.6 2.8-2.4-.4-1 1 3 1.8 1.8 3 1-1-.4-2.4 2.8-2.6 3.4 5.4 1.4-1.4-1.8-6.8 2.6-2.6c1-1 1.2-2.4.4-3.2Z" {...S} strokeWidth={1.4} /></>,
  home: <><path d="M3 9.2 10 3.2l7 6" {...S} /><path d="M5 8v8.6h10V8" {...S} /><path d="M8.4 16.6v-4.4h3.2v4.4" {...S} /></>,
  goal: <><circle cx="9" cy="11" r="6.2" {...S} /><circle cx="9" cy="11" r="2.6" {...S} /><path d="m9 11 7.4-7.4M13.8 3.6h2.6v2.6" {...S} /></>,
  idea: <><path d="M7.4 14.2c0-2-2.6-3.1-2.6-6a5.2 5.2 0 0 1 10.4 0c0 2.9-2.6 4-2.6 6Z" {...S} /><path d="M7.8 17h4.4M10 8v3" {...S} /></>,
  star: <><path d="m10 2.8 2.2 4.6 5 .6-3.7 3.5 1 5L10 14l-4.5 2.5 1-5L2.8 8l5-.6Z" {...S} /></>,
  note: <><path d="M5 2.8h7l3 3v11.4H5Z" {...S} /><path d="M12 2.8v3h3M7.6 9.6h4.8M7.6 12.6h4.8" {...S} /></>,
};

export const WidgetGlyph = ({ icon, size }: { icon: WidgetIcon; size?: number }) => <Svg size={size}>{WIDGET[icon]}</Svg>;
export const MiscGlyph = ({ icon, size }: { icon: MiscIcon; size?: number }) => <Svg size={size}>{MISC[icon]}</Svg>;

/** Griff zum Verschieben: sechs Punkte wie in der Liste der Einstellungen. */
export const GRIP = (
  <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
    {[3, 7, 11].map((y) => [4.5, 9.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
  </svg>
);
export const PLUS = <Svg size={18}><path d="M10 4v12M4 10h12" {...S} strokeWidth={2} /></Svg>;
export const CLOSE = <Svg size={14}><path d="M5 5l10 10M15 5 5 15" {...S} strokeWidth={2.2} /></Svg>;
/** Kleiner: zwei Pfeile nach innen. */
export const SHRINK = <Svg size={18}><path d="M3.6 8.6h5v-5M16.4 11.4h-5v5M8.6 8.6 3.4 3.4M11.4 11.4l5.2 5.2" {...S} /></Svg>;
/** Größer: zwei Pfeile nach außen. */
export const GROW = <Svg size={18}><path d="M11.4 3.6h5v5M8.6 16.4h-5v-5M16.4 3.6l-5 5M3.6 16.4l5-5" {...S} /></Svg>;
export const PENCIL = <Svg size={16}><path d="m12.6 3.6 3.8 3.8L7.6 16.2H3.8v-3.8Z" {...S} /><path d="m11 5.2 3.8 3.8" {...S} /></Svg>;
export const CHECK = <Svg size={14}><path d="m4.2 10.4 3.4 3.4 8.2-8.2" {...S} strokeWidth={2.2} /></Svg>;
