"use client";

/**
 * Raster der Widgets mit Bearbeitungsmodus wie auf dem Startbildschirm eines
 * Handys: Schalter oben rechts oder langes Drücken auf ein Widget. Im Modus
 * lassen sich Widgets verschieben (ziehen am Griff oder Pfeiltasten),
 * vergrößern, verkleinern, entfernen (mit Rückgängig) und hinzufügen. Jede
 * Änderung wird sofort gespeichert (Einstellungen, lib/store/prefs.ts).
 */
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  added, moveNextTo, removed, resized, SIZE_NAMES, sizeOf, TILE_IDS, TILES, widgetSpans,
  type TileId, type TileState, type WidgetSize,
} from "@/lib/dashboard/tiles";
import { PLANS } from "@/lib/plans/config";
import { getUpgradePlan, hasFeature } from "@/lib/plans/entitlements";
import { useAccess } from "@/lib/plans/client";
import { prefs } from "@/lib/store/prefs";
import { clearDashboardEdit, useDashboardEditRequest } from "@/lib/store/dashboard-edit";
import { useReducedMotion } from "@/lib/url";
import { Modal } from "../ui";
import { PlanBadge, upgradeHref, useFeature } from "../plan/Gate";
import { CHECK, CLOSE, GRIP, GROW, PENCIL, PLUS, SHRINK, WidgetGlyph } from "./icons";

/** So lange hält man ein Widget, bis der Bearbeitungsmodus beginnt. */
export const LONG_PRESS_MS = 500;
/** Im Modus: kurzes Halten mit dem Finger, dann wird gezogen (Wischen scrollt weiter). */
const HOLD_TO_DRAG_MS = 220;
/** So weit darf sich der Finger beim Halten bewegen, sonst gilt es als Scrollen. */
const MOVE_TOLERANCE = 8;
const SIZE_PIPS: Record<WidgetSize, number> = { s: 1, m: 2, l: 3 };

type Focus = { id: TileId; part: "grip" | "x" | "shrink" | "grow" } | { id: null; part: "undo" | "add" };

interface Press {
  id: TileId;
  pointerId: number;
  type: string;
  x: number;
  y: number;
  timer: number;
}
interface Drag {
  id: TileId;
  pointerId: number;
  x: number;
  y: number;
  /** Abstand des Zeigers zur linken oberen Ecke des Widgets beim Greifen */
  gx: number;
  gy: number;
  /** Zuletzt getauscht mit diesem Widget an dieser Stelle: verhindert Hin- und Herspringen */
  last: { target: TileId; x: number; y: number } | null;
  moved: boolean;
}

export function WidgetBoard(props: {
  /** Sichtbare Widgets in ihrer Reihenfolge */
  visible: readonly TileState[];
  /** Linker Teil der Leiste außerhalb des Modus, etwa die Zeitraumwahl */
  start: ReactNode;
  render: (t: TileState, size: WidgetSize) => ReactNode;
}) {
  const { visible } = props;
  const access = useAccess();
  const can = useFeature("dashboard.customize");
  const calm = useReducedMotion();
  const [editing, setEditing] = useState(false);
  const on = editing && can === true;
  const [gallery, setGallery] = useState(false);
  const [undo, setUndo] = useState<{ id: TileId; name: string; tiles: TileState[]; achievements: boolean } | null>(null);
  const [say, setSay] = useState("");
  const [dragId, setDragId] = useState<TileId | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const focusNext = useRef<Focus | null>(null);

  // „Dashboard bearbeiten“ aus Schnellzugriff oder Einstellungen öffnet den Modus einmal.
  const asked = useDashboardEditRequest();
  if (asked && !editing) setEditing(true);
  useEffect(() => {
    if (asked) clearDashboardEdit();
  }, [asked]);

  const n = visible.length;
  const sizes = visible.map(sizeOf);
  const w4 = widgetSpans(sizes, 4);
  const w2 = widgetSpans(sizes, 2);
  const name = (id: TileId) => TILES[id].name;

  /** Jede Änderung geht sofort in die Einstellungen; Rückgängig gilt nur für die letzte Entfernung. */
  const change = (fn: (list: TileState[]) => TileState[], message: string) => {
    prefs.set((cur) => ({ ...cur, tiles: fn(cur.tiles) }));
    setUndo(null);
    setSay(message);
  };

  const finish = () => {
    setEditing(false);
    setGallery(false);
    setUndo(null);
    setSay("Bearbeitung beendet. Alles ist gespeichert.");
  };

  const start = () => {
    setEditing(true);
    setSay("Bearbeiten: Widgets verschieben, Größe ändern, entfernen oder hinzufügen. Escape beendet.");
  };

  const moveTo = (id: TileId, to: number) => {
    const from = visible.findIndex((t) => t.id === id);
    if (from < 0 || to < 0 || to >= n || to === from) return;
    change((list) => moveNextTo(list, id, visible[to].id, to > from), `${name(id)}: Position ${to + 1} von ${n}`);
  };

  const resize = (t: TileState, step: 1 | -1) => {
    const i = ["s", "m", "l"].indexOf(sizeOf(t)) + step;
    const next = (["s", "m", "l"] as const)[i];
    if (!next) return;
    change((list) => resized(list, t.id, step), `${name(t.id)}: ${SIZE_NAMES[next]}`);
    // Erreicht das Widget die Grenze, wird der Knopf inaktiv; der Fokus wechselt auf den anderen.
    focusNext.current = { id: t.id, part: next === "s" ? "grow" : next === "l" ? "shrink" : step > 0 ? "grow" : "shrink" };
  };

  const remove = (t: TileState) => {
    const cur = prefs.get();
    prefs.set((x) => ({ ...x, tiles: removed(x.tiles, t.id) }));
    setUndo({ id: t.id, name: name(t.id), tiles: cur.tiles, achievements: cur.achievements });
    setSay(`${name(t.id)} entfernt`);
    focusNext.current = { id: null, part: "undo" };
  };

  const restore = () => {
    if (!undo) return;
    prefs.set((x) => ({ ...x, tiles: undo.tiles, achievements: undo.achievements }));
    setUndo(null);
    setSay(`${undo.name} ist wieder da`);
    focusNext.current = { id: undo.id, part: "grip" };
  };

  const add = (id: TileId) => {
    const last = visible.length ? visible[visible.length - 1].id : null;
    prefs.set((x) => ({ ...x, tiles: added(x.tiles, id, last), achievements: id === "achievements" ? true : x.achievements }));
    setGallery(false);
    setUndo(null);
    setSay(`${name(id)} hinzugefügt, am Ende`);
    focusNext.current = { id, part: "grip" };
  };

  // Fokus nach einer Änderung dorthin, wo es weitergeht; neue Widgets in den Blick holen.
  useLayoutEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    const el = f.id
      ? grid.current?.querySelector<HTMLElement>(`[data-tile="${f.id}"] .w-${f.part}`)
      : document.getElementById(f.part === "undo" ? "w-undo" : "w-add");
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  });

  // Escape beendet den Modus, solange kein Dialog offen ist.
  useEffect(() => {
    if (!on) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      setEditing(false);
      setGallery(false);
      setUndo(null);
      setSay("Bearbeitung beendet. Alles ist gespeichert.");
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [on]);

  // ---------- Ziehen ----------

  const slotOf = (id: TileId) => grid.current?.querySelector<HTMLElement>(`.slot[data-tile="${id}"]`) ?? null;

  /** Das gezogene Widget folgt dem Zeiger; gemessen wird ohne Verschiebung, also an seinem Platz im Raster. */
  const follow = () => {
    const d = drag.current;
    const el = d ? slotOf(d.id) : null;
    if (!d || !el) return;
    el.style.transform = "";
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${Math.round(d.x - d.gx - r.left)}px, ${Math.round(d.y - d.gy - r.top)}px)`;
  };
  // Nach jedem Umsortieren steht das Widget an neuer Stelle im Raster: sofort nachziehen.
  useLayoutEffect(() => follow());

  const stopDrag = useRef<() => void>(() => {});

  const beginDrag = (id: TileId, pointerId: number, x: number, y: number) => {
    const el = slotOf(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const d: Drag = { id, pointerId, x, y, gx: x - r.left, gy: y - r.top, last: null, moved: false };
    drag.current = d;
    setDragId(id);
    navigator.vibrate?.(12);
    let raf = 0;
    const scroll = () => {
      const cur = drag.current;
      if (!cur) return;
      const edge = 72;
      const dy = cur.y < edge ? -Math.ceil((edge - cur.y) / 6) : cur.y > window.innerHeight - edge ? Math.ceil((cur.y - (window.innerHeight - edge)) / 6) : 0;
      if (dy) {
        window.scrollBy(0, dy);
        follow();
      }
      raf = requestAnimationFrame(scroll);
    };
    raf = requestAnimationFrame(scroll);
    const move = (e: PointerEvent) => {
      const cur = drag.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      cur.x = e.clientX;
      cur.y = e.clientY;
      cur.moved = true;
      follow();
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".slot[data-tile]");
      const target = over?.dataset.tile as TileId | undefined;
      if (!target || target === cur.id) return;
      if (cur.last && cur.last.target === target && Math.hypot(e.clientX - cur.last.x, e.clientY - cur.last.y) < 24) return;
      cur.last = { target, x: e.clientX, y: e.clientY };
      const list = prefs.get().tiles;
      const after = list.findIndex((t) => t.id === target) > list.findIndex((t) => t.id === cur.id);
      prefs.set((x) => ({ ...x, tiles: moveNextTo(x.tiles, cur.id, target, after) }));
    };
    // Während des Ziehens scrollt der Finger nicht die Seite.
    const noScroll = (e: TouchEvent) => {
      if (drag.current) e.preventDefault();
    };
    const end = (e?: PointerEvent) => {
      const cur = drag.current;
      if (!cur || (e && e.pointerId !== cur.pointerId)) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      document.removeEventListener("touchmove", noScroll);
      cancelAnimationFrame(raf);
      const el2 = slotOf(cur.id);
      if (el2) el2.style.transform = "";
      drag.current = null;
      setDragId(null);
      setUndo(null);
      const list = prefs.get().tiles.filter((t) => visible.some((v) => v.id === t.id));
      const at = list.findIndex((t) => t.id === cur.id);
      if (cur.moved) setSay(`${name(cur.id)}: Position ${at + 1} von ${list.length}`);
      // Den Klick, der dem Loslassen folgen kann, nicht als Antippen werten (am Handy kommt er etwas später).
      window.setTimeout(() => (suppressClick.current = false), 350);
    };
    stopDrag.current = () => end();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    document.addEventListener("touchmove", noScroll, { passive: false });
  };

  useEffect(() => () => stopDrag.current(), []);

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };

  /**
   * Langes Drücken auf ein Widget startet den Modus und hebt das Widget an;
   * wer den Finger liegen lässt, zieht es gleich weiter. Im Modus genügt mit
   * der Maus ein Zug, mit dem Finger ein kurzes Halten.
   */
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (can !== true || drag.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    const el = e.target as Element;
    if (el.closest("dialog, input, textarea, select, [contenteditable='true'], .w-tools, .w-addslot")) return;
    const slot = el.closest<HTMLElement>(".slot[data-tile]");
    if (!slot) return;
    const id = slot.dataset.tile as TileId;
    cancelPress();
    const { pointerId, clientX: x, clientY: y, pointerType: type } = e;
    if (on && type !== "touch") {
      press.current = { id, pointerId, type, x, y, timer: 0 };
      return;
    }
    const timer = window.setTimeout(() => {
      const pr = press.current;
      press.current = null;
      if (!pr) return;
      if (!on) {
        suppressClick.current = true;
        start();
      }
      beginDrag(pr.id, pr.pointerId, pr.x, pr.y);
    }, on ? HOLD_TO_DRAG_MS : LONG_PRESS_MS);
    press.current = { id, pointerId, type, x, y, timer };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pr = press.current;
    if (!pr || e.pointerId !== pr.pointerId) return;
    const dist = Math.hypot(e.clientX - pr.x, e.clientY - pr.y);
    if (pr.timer === 0) {
      // Maus im Modus: ab ein paar Pixeln wird gezogen.
      if (dist > 4) {
        press.current = null;
        beginDrag(pr.id, pr.pointerId, pr.x, pr.y);
      }
      return;
    }
    if (dist > MOVE_TOLERANCE) cancelPress();
  };

  // ---------- Galerie ----------

  const allowed = (id: TileId) => !access || hasFeature(access.ent, TILES[id].feature);
  const shownIds = new Set(visible.map((t) => t.id));
  // Was nicht zu sehen ist: ausgeblendet, nur in der Expertenansicht, oder im Tarif nicht enthalten.
  const offer = TILE_IDS.filter((id) => !shownIds.has(id)).map((id) => ({ id, locked: !allowed(id) }));
  // Bearbeiten steht in jedem Tarif zur Verfügung (config.ts); fehlt es doch, nennt das Schild den Tarif.
  const need = can === false ? getUpgradePlan("dashboard.customize") : null;
  const lockedBy = need && need !== "free" ? need : null;

  return (
    <>
      <div className={`dash-bar${on ? " editing" : ""}`}>
        {on ? (
          <div className="edit-tools">
            <button type="button" id="w-add" className="btn sm" onClick={() => setGallery(true)}>
              <span aria-hidden="true">{PLUS}</span> Widget hinzufügen
            </button>
            <span className="edit-saved"><span aria-hidden="true">{CHECK}</span> Automatisch gespeichert</span>
          </div>
        ) : props.start}
        <button
          type="button" role="switch" aria-checked={on} className="edit-sw" disabled={can === false}
          onClick={() => (on ? finish() : start())}
          title={on ? "Bearbeitung beenden (Escape)" : "Widgets anordnen, vergrößern, entfernen oder hinzufügen. Oder ein Widget lange drücken."}
        >
          <span className="edit-sw-l"><span aria-hidden="true">{PENCIL}</span>Bearbeiten</span>
          <span className="edit-sw-t" aria-hidden="true"><i /></span>
        </button>
        {lockedBy && <PlanBadge plan={lockedBy} lock />}
      </div>

      <div
        ref={grid}
        className={`tiles${on ? " editing" : ""}${dragId ? " dragging" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onContextMenu={(e) => {
          // Langes Drücken am Handy öffnet sonst das Kontextmenü.
          if (press.current || drag.current || suppressClick.current) e.preventDefault();
        }}
        onClickCapture={(e) => {
          if (!suppressClick.current) return;
          e.preventDefault();
          e.stopPropagation();
          suppressClick.current = false;
        }}
      >
        {visible.map((t, i) => {
          const size = sizeOf(t);
          const nm = name(t.id);
          return (
            <div
              key={t.id} className={`slot${dragId === t.id ? " lifted" : ""}`} data-tile={t.id} data-size={size}
              data-w4={w4[i]} data-w2={w2[i]}
            >
              <div className="w-face" inert={on || undefined}>{props.render(t, size)}</div>
              {on && (
                <div className="w-tools">
                  <button
                    type="button" className="w-grip" aria-label={`${nm} verschieben, Position ${i + 1} von ${n}. Pfeiltasten verschieben.`}
                    onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => {
                      const k = e.key;
                      const to = k === "Home" ? 0 : k === "End" ? n - 1 : k === "ArrowLeft" || k === "ArrowUp" ? i - 1 : k === "ArrowRight" || k === "ArrowDown" ? i + 1 : null;
                      if (to == null) return;
                      e.preventDefault();
                      focusNext.current = { id: t.id, part: "grip" };
                      moveTo(t.id, to);
                    }}
                    onPointerDown={(e) => {
                      if (e.pointerType === "mouse" && e.button !== 0) return;
                      e.preventDefault();
                      cancelPress();
                      beginDrag(t.id, e.pointerId, e.clientX, e.clientY);
                    }}
                  >
                    {GRIP}
                  </button>
                  <button type="button" className="w-x" aria-label={`${nm} entfernen`} onClick={() => remove(t)}>{CLOSE}</button>
                  <span className="w-size" role="group" aria-label={`Größe von ${nm}: ${SIZE_NAMES[size]}`}>
                    <button type="button" className="w-shrink" aria-label={`${nm} verkleinern`} disabled={size === "s"} onClick={() => resize(t, -1)}>{SHRINK}</button>
                    <span className="w-pips" aria-hidden="true">
                      {[1, 2, 3].map((k) => <i key={k} className={k <= SIZE_PIPS[size] ? "on" : ""} />)}
                    </span>
                    <button type="button" className="w-grow" aria-label={`${nm} vergrößern`} disabled={size === "l"} onClick={() => resize(t, 1)}>{GROW}</button>
                  </span>
                </div>
              )}
            </div>
          );
        })}
        {on && (
          <button type="button" className="w-addslot" onClick={() => setGallery(true)}>
            <span aria-hidden="true">{PLUS}</span> Widget hinzufügen
          </button>
        )}
        {!n && !on && (
          <div className="w-none">
            <b>Keine Widgets</b>
            <span>Mit „Bearbeiten“ fügst du hinzu, was du sehen willst.</span>
          </div>
        )}
      </div>

      {on && undo && (
        <div className="w-toast" role="group" aria-label="Entfernt">
          <span>„{undo.name}“ entfernt.</span>
          <button type="button" id="w-undo" className="btn sec sm" onClick={restore}>Rückgängig</button>
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>

      {gallery && (
        <Modal title="Widget hinzufügen" size="narrow" className="gal" onClose={() => setGallery(false)}>
          <div className="cb">
            {offer.length ? (
              <ul className="gal-l">
                {offer.map(({ id, locked }) => {
                  const def = TILES[id];
                  const plan = locked ? getUpgradePlan(def.feature) : null;
                  return (
                    <li key={id}>
                      {locked ? (
                        <div className="gal-i locked">
                          <span className="gal-ic"><WidgetGlyph icon={def.icon} /></span>
                          <span className="gal-tx"><b>{def.name}</b><small>{def.desc}</small></span>
                          {plan && <Link className="gal-plan" href={upgradeHref(def.feature, plan)} aria-label={`${def.name}: in ${PLANS[plan].name} enthalten, Tarife ansehen`}><PlanBadge plan={plan} lock /></Link>}
                        </div>
                      ) : (
                        <button type="button" className="gal-i" onClick={() => add(id)}>
                          <span className="gal-ic"><WidgetGlyph icon={def.icon} /></span>
                          <span className="gal-tx"><b>{def.name}</b><small>{def.desc}</small></span>
                          <span className="gal-add" aria-hidden="true">{PLUS}</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="tiny muted" style={{ margin: 0 }}>Alle Widgets stehen schon auf deinem Dashboard.</p>
            )}
            <p className="gal-more"><Link href="/cockpit/einstellungen#dashboard">Kennzahlen und Liste in den Einstellungen</Link></p>
          </div>
        </Modal>
      )}
    </>
  );
}
