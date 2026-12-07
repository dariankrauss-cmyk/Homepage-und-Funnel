/**
 * Y-Achse für Zählwerte wie Termine oder Euro: glatte Schritte (1, 2, 5, 10 …)
 * und höchstens fünf Teilstriche. Kein Wert steht doppelt an der Achse, auch
 * wenn es nur einen einzigen Termin gibt.
 */
export function countAxis(maxValue: number): { top: number; ticks: number[] } {
  const m = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 0;
  const raw = Math.max(1, m / 4);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * mag).find((s) => s >= raw - 1e-9) ?? 10 * mag;
  const top = Math.max(step, Math.ceil(m / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let k = 0; k * step <= top + 1e-9; k++) ticks.push(k * step);
  return { top, ticks };
}
