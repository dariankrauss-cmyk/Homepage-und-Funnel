"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CATEGORIES } from "@/lib/domain/catalog";
import type { DateStr } from "@/lib/domain/dates";
import {
  OWN_TASK_EXAMPLE, OWN_TASK_LIMITS, activeTaskNamed, cleanTarget, cleanTaskName, freeSuggestions, takenHint, type OwnCategory,
} from "@/lib/domain/own-tasks";
import type { Task, TaskVersion } from "@/lib/domain/tasks";
import * as store from "@/lib/store/local";
import { LimitMeter, useLimit } from "../plan/Gate";

type Undo = { id: string; name: string; revived: boolean; before: TaskVersion[] };
type Focus = "name" | "toggle" | "undo" | "manage";

/**
 * „+ Eigenes Feld“ unter Gesundheit und Entwicklung: ein Feld mit eigenem
 * Namen direkt in der Planung anlegen, auf Wunsch mit Tagesziel. Es gilt ab
 * heute und ist danach eine Aufgabe wie jede andere: ändern und archivieren
 * unter „Aufgaben verwalten“. Die Tarifgrenze kommt aus der zentralen
 * Tarif-Konfiguration (useLimit), wie im Dialog „Aufgaben verwalten“.
 */
export function OwnTaskAdd(props: { category: OwnCategory; today: DateStr; tasks: Task[]; onManage: () => void }) {
  const { category, today, tasks, onManage } = props;
  const uid = useId();
  const area = CATEGORIES[category].name;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("1");
  const [msg, setMsg] = useState("");
  const [undo, setUndo] = useState<Undo | null>(null);

  // Nach Öffnen, Anlegen, Rückgängig und Schließen steht der Fokus dort, wo es weitergeht.
  // Ist das Ziel noch nicht da (Tarifgrenze) oder liegt es hinter einem offenen
  // Dialog („Aufgaben verwalten“), bleibt der Wunsch bis zum nächsten Zeichnen.
  const want = useRef<Focus | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const manageRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const k = want.current;
    const el = k === "name" ? nameRef.current : k === "toggle" ? toggleRef.current : k === "undo" ? undoRef.current : k === "manage" ? manageRef.current : null;
    if (!el) return;
    el.focus();
    if (document.activeElement === el) want.current = null;
  });

  const active = tasks.filter((t) => !t.archived).length;
  const limit = useLimit("tasks", active);
  const blocked = limit !== null && !limit.canCreate;
  const nearLimit = limit !== null && limit.left !== null && limit.left <= 2;
  const clean = cleanTaskName(name);
  const taken = activeTaskNamed(tasks, clean);
  const goal = cleanTarget(target);
  const suggestions = freeSuggestions(tasks, category);

  const show = () => {
    setOpen(true);
    setMsg("");
    setUndo(null);
    want.current = blocked ? "manage" : "name";
  };
  // Aus dem Hinweis zur Tarifgrenze: Ist danach wieder Platz, geht es im Namensfeld weiter.
  const manage = () => {
    want.current = "name";
    onManage();
  };
  const close = () => {
    setOpen(false);
    setName("");
    setTarget("1");
    setMsg("");
    setUndo(null);
    want.current = "toggle";
  };

  const add = (raw: string) => {
    if (blocked) return;
    const r = store.addOwnTask({ name: raw, category, target: goal }, today);
    if (!r.ok) return;
    setName("");
    setTarget("1");
    setUndo({ id: r.id, name: r.name, revived: r.revived, before: r.before });
    // Ist danach die Tarifgrenze erreicht, verschwindet das Eingabefeld; dann geht es bei „Rückgängig“ weiter.
    const full = limit?.limit != null && active + 1 >= limit.limit;
    setMsg(
      r.revived
        ? `„${r.name}“ ist wieder da und zählt ab heute zu deinen Tageszielen. Der frühere Verlauf bleibt erhalten.`
        : `„${r.name}“ steht jetzt unter ${area} und zählt ab heute zu deinen Tageszielen.`,
    );
    want.current = full ? "undo" : "name";
  };

  const onEscape = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };

  const revert = () => {
    if (!undo) return;
    store.undoOwnTask(undo.id, undo.before);
    setMsg(undo.revived ? `„${undo.name}“ ist wieder archiviert.` : `„${undo.name}“ ist wieder entfernt.`);
    setUndo(null);
    want.current = open ? "name" : "toggle";
  };

  return (
    <div className="own">
      {!open ? (
        <button ref={toggleRef} type="button" className="own-add" aria-label={`Eigenes Feld unter ${area} hinzufügen`} onClick={show}>
          <span className="own-plus" aria-hidden="true">+</span>
          Eigenes Feld
        </button>
      ) : blocked ? (
        <div className="own-form" role="group" aria-label={`Eigenes Feld unter ${area}`} onKeyDown={onEscape}>
          <LimitMeter resource="tasks" usage={active} className="own-limit" />
          <p className="own-note">Archivierst du eine Aufgabe, ist wieder Platz für ein eigenes Feld.</p>
          <div className="own-btns">
            <button ref={manageRef} type="button" className="btn sec sm" onClick={manage}>Aufgaben verwalten</button>
            <button type="button" className="btn sec sm" onClick={close}>Schließen</button>
          </div>
        </div>
      ) : (
        <form
          className="own-form" aria-label={`Eigenes Feld unter ${area}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (clean && !taken) add(clean);
          }}
          onKeyDown={onEscape}
        >
          <div className="own-line">
            <label className="fl own-name">
              Name
              <input
                ref={nameRef} type="text" autoComplete="off" maxLength={OWN_TASK_LIMITS.name}
                placeholder={`z. B. ${suggestions[0] ?? OWN_TASK_EXAMPLE[category]}`} value={name} aria-describedby={`${uid}-hint`}
                aria-invalid={taken ? true : undefined} onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="fl own-goal">
              Tagesziel
              <input
                type="number" min={1} max={OWN_TASK_LIMITS.target} step={1} inputMode="numeric" value={target}
                aria-describedby={`${uid}-hint`} onChange={(e) => setTarget(e.target.value)}
                onBlur={() => setTarget(String(goal))}
              />
            </label>
          </div>
          <p className={`own-hint${taken ? " bad" : ""}`} id={`${uid}-hint`}>
            {taken ? takenHint(taken) : goal > 1 ? `Zum Hochzählen, Ziel ${goal} am Tag.` : "Zum Abhaken, einmal am Tag."}
          </p>
          {suggestions.length > 0 && (
            <div className="own-sug" role="group" aria-label={`Vorschläge für ${area}`}>
              {suggestions.map((n) => (
                <button key={n} type="button" className="chip" aria-label={`${n} unter ${area} hinzufügen`} onClick={() => add(n)}>
                  + {n}
                </button>
              ))}
            </div>
          )}
          {nearLimit && <LimitMeter resource="tasks" usage={active} className="own-limit" />}
          <div className="own-btns">
            <button type="submit" className="btn sm" disabled={!clean || !!taken}>Hinzufügen</button>
            <button type="button" className="btn sec sm" onClick={close}>{undo && !clean ? "Fertig" : "Abbrechen"}</button>
            <span className="own-note">Umbenennen, ändern oder archivieren kannst du es später unter „Aufgaben verwalten“.</span>
          </div>
        </form>
      )}
      <p className="own-msg" role="status">
        {msg}
        {undo && <> <button ref={undoRef} type="button" className="linkbtn" onClick={revert}>Rückgängig</button></>}
      </p>
    </div>
  );
}
