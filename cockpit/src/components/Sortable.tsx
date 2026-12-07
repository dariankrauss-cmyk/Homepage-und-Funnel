"use client";

import { useRef, useState, type ReactNode } from "react";

/**
 * Liste zum Umsortieren. Ziehen am Griff mit Maus, Finger oder Stift;
 * dazu Pfeiltasten am Griff und Schaltflächen nach oben und unten, damit
 * es ohne Ziehen geht (WCAG 2.5.7).
 */
export function Sortable<T>(props: {
  items: readonly T[];
  keyOf: (item: T) => string;
  nameOf: (item: T) => string;
  render: (item: T, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const drag = useRef<{ index: number; id: number } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const n = props.items.length;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= n || from === to) return;
    props.onMove(from, to);
  };

  return (
    <ol className="sortable" aria-label={props.label}>
      {props.items.map((item, i) => {
        const key = props.keyOf(item);
        const name = props.nameOf(item);
        return (
          <li key={key} ref={(el) => { rows.current[i] = el; }} className={active === key ? "dragging" : undefined}>
            <button
              type="button" className="handle" disabled={props.disabled}
              aria-label={`${name} verschieben, Position ${i + 1} von ${n}. Pfeiltasten verschieben.`}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const to = i + (e.key === "ArrowUp" ? -1 : 1);
                  move(i, to);
                  requestAnimationFrame(() => rows.current[Math.max(0, Math.min(n - 1, to))]?.querySelector<HTMLButtonElement>(".handle")?.focus());
                }
              }}
              onPointerDown={(e) => {
                if (props.disabled || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { index: i, id: e.pointerId };
                setActive(key);
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.id !== e.pointerId) return;
                const prev = rows.current[d.index - 1]?.getBoundingClientRect();
                const next = rows.current[d.index + 1]?.getBoundingClientRect();
                if (prev && e.clientY < prev.top + prev.height / 2) {
                  move(d.index, d.index - 1);
                  d.index -= 1;
                } else if (next && e.clientY > next.top + next.height / 2) {
                  move(d.index, d.index + 1);
                  d.index += 1;
                }
              }}
              onPointerUp={() => { drag.current = null; setActive(null); }}
              onPointerCancel={() => { drag.current = null; setActive(null); }}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                {[3, 7, 11].map((y) => [4.5, 9.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
              </svg>
            </button>
            <div className="sortable-body">{props.render(item, i)}</div>
            <span className="sortable-mv">
              <button type="button" className="icb" disabled={props.disabled || i === 0} aria-label={`${name} nach oben`} onClick={() => move(i, i - 1)}>↑</button>
              <button type="button" className="icb" disabled={props.disabled || i === n - 1} aria-label={`${name} nach unten`} onClick={() => move(i, i + 1)}>↓</button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
