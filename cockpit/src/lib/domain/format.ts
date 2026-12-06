/** Deutsche Zahlenformate. Ohne Wert erscheint „–“, nie eine Null, die wie ein Ergebnis aussieht. */
const nf0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

export const DASH = "–";

export const num = (v: number): string => nf0.format(v);
export const num1 = (v: number): string => nf1.format(v);
export const pct = (v: number | null | undefined): string => (v == null ? DASH : `${nf0.format(Math.round(v * 100))} %`);
export const pct1 = (v: number | null | undefined): string => (v == null ? DASH : `${nf1.format(v * 100)} %`);
export const eur = (v: number | null | undefined): string => `${nf0.format(Math.round(v || 0))} €`;
