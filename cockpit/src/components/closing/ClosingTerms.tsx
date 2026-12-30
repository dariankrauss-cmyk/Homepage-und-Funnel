"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  CLOSING_DEFAULTS, CLOSING_KEYS, CLOSING_LIMITS, CLOSING_SUGGESTIONS, cleanName, closingName, emptyClosing, nameTaken,
  type ClosingField, type ClosingKey, type ClosingSetup,
} from "@/lib/domain/closing";
import { useStore } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { Modal, onLeave } from "../ui";

const FIXED_HINT: Record<ClosingKey, string> = {
  clients: "Zählt in der Leistungskette als Abschluss.",
  partners: "Zählt für sich.",
};

const EMPTY = emptyClosing();

/**
 * Begriffe für Abschlüsse: die zwei festen Felder umbenennen, bis zu vier
 * eigene Felder anlegen, umbenennen und entfernen. Jede Änderung gilt sofort
 * und überall im Cockpit; die gezählten Werte hängen an der Kennung des Felds.
 */
export function ClosingTerms({ focusAdd = false }: { focusAdd?: boolean }) {
  const s = useStore();
  const c: ClosingSetup = s?.state.data.closing ?? EMPTY;
  const uid = useId();
  const [newName, setNewName] = useState("");
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [undo, setUndo] = useState<{ field: ClosingField; at: number } | null>(null);
  // Nach Anlegen, Entfernen und Rückgängig steht der Fokus dort, wo es weitergeht.
  // Ziele tragen data-fk; gesucht wird erst nach dem Zeichnen.
  const root = useRef<HTMLDivElement>(null);
  const wantFocus = useRef<string | null>(focusAdd ? "add" : null);
  useEffect(() => {
    const key = wantFocus.current;
    const el = key ? root.current?.querySelector<HTMLElement>(`[data-fk="${key}"]`) : null;
    if (!el) return;
    wantFocus.current = null;
    // Im Dialog erst, wenn er offen ist: der öffnet sich nach diesem Effekt.
    requestAnimationFrame(() => el.focus());
  });

  const full = c.extra.length >= CLOSING_LIMITS.extra;
  const suggestions = CLOSING_SUGGESTIONS.filter((n) => !nameTaken(c, n, ""));

  const add = (raw: string) => {
    const name = cleanName(raw);
    if (!name) return;
    if (nameTaken(c, name, "")) {
      setMsg({ text: `„${name}“ gibt es schon.`, bad: true });
      return;
    }
    const r = store.addClosingField(name);
    if (!r) return;
    setNewName("");
    setUndo(null);
    setMsg({
      text: r.revived
        ? `„${name}“ ist wieder da, mit den Werten, die du schon gezählt hattest.`
        : `„${name}“ steht jetzt in der Tagesplanung unter „Abschluss“.`,
    });
    wantFocus.current = c.extra.length + 1 >= CLOSING_LIMITS.extra ? `x:${r.id}` : "add";
  };

  const remove = (f: ClosingField) => {
    const r = store.removeClosingField(f.id);
    if (!r) return;
    setUndo(r);
    setMsg({ text: `„${f.name}“ entfernt. Die Werte bleiben gespeichert und kommen zurück, wenn du wieder ein Feld „${f.name}“ anlegst.` });
    wantFocus.current = "undo";
  };

  const restore = () => {
    if (!undo) return;
    store.restoreClosingField(undo.field, undo.at);
    setMsg({ text: `„${undo.field.name}“ ist wieder da.` });
    setUndo(null);
    wantFocus.current = `x:${undo.field.id}`;
  };

  return (
    <div className="ct" ref={root}>
      <p className="ct-lead">
        Nenn die Felder so, wie ihr im Vertrieb sprecht. Die Namen gelten überall im Cockpit; deine Zahlen bleiben beim Umbenennen erhalten.
      </p>

      <div className="ct-set" role="group" aria-labelledby={`${uid}-fixed`}>
        <h3 id={`${uid}-fixed`} className="ct-h">Feste Felder</h3>
        {CLOSING_KEYS.map((k, i) => (
          <NameRow
            key={k} id={`${uid}-${k}`} label={`Feld ${i + 1}`} value={closingName(c, k)} placeholder={CLOSING_DEFAULTS[k]} allowEmpty
            hint={<>{FIXED_HINT[k]} Leer lassen für „{CLOSING_DEFAULTS[k]}“.</>}
            taken={(v) => nameTaken(c, v, k)} onCommit={(v) => store.setClosingName(k, v)}
          />
        ))}
      </div>

      <div className="ct-set" role="group" aria-labelledby={`${uid}-own`}>
        <h3 id={`${uid}-own`} className="ct-h">
          Eigene Felder <span className="ct-count">{c.extra.length} von {CLOSING_LIMITS.extra}</span>
        </h3>
        {c.extra.map((f, i) => (
          <NameRow
            key={f.id} id={`${uid}-${f.id}`} label={`Eigenes Feld ${i + 1}`} value={f.name} focusKey={`x:${f.id}`}
            taken={(v) => nameTaken(c, v, f.id)} onCommit={(v) => store.renameClosingField(f.id, v)}
            after={<button type="button" className="btn sec sm" aria-label={`${f.name} entfernen`} onClick={() => remove(f)}>Entfernen</button>}
          />
        ))}
        {full ? (
          <p className="ct-full">Alle {CLOSING_LIMITS.extra} eigenen Felder sind belegt. Entferne eins, um ein neues anzulegen.</p>
        ) : (
          <div className="ct-row">
            <label className="ct-l" htmlFor={`${uid}-add`}>Neues Feld</label>
            <form
              className="ct-line"
              onSubmit={(e) => {
                e.preventDefault();
                add(newName);
              }}
            >
              <input
                id={`${uid}-add`} data-fk="add" type="text" autoComplete="off" maxLength={CLOSING_LIMITS.name}
                placeholder="z. B. Policen" value={newName} onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn sm" disabled={!cleanName(newName)}>Hinzufügen</button>
            </form>
            {suggestions.length > 0 && (
              <div className="ct-sug" role="group" aria-label="Vorschläge">
                {suggestions.map((n) => (
                  <button key={n} type="button" className="chip" aria-label={`${n} als Feld hinzufügen`} onClick={() => add(n)}>+ {n}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <p className={`ct-msg${msg?.bad ? " bad" : ""}`} role="status">
        {msg?.text}
        {undo && <> <button type="button" data-fk="undo" className="linkbtn" onClick={restore}>Rückgängig</button></>}
      </p>
    </div>
  );
}

/**
 * Ein Name mit eigenem Entwurf: Während du tippst, überschreibt kein Speichern
 * den Text. Übernommen wird beim Verlassen, mit Enter, wenn die Seite in den
 * Hintergrund geht und wenn sich der Dialog schließt. Ein doppelter Name wird
 * angezeigt und nicht übernommen; ohne `allowEmpty` auch kein leerer.
 */
function NameRow(props: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  hint?: ReactNode;
  allowEmpty?: boolean;
  taken: (v: string) => boolean;
  onCommit: (v: string) => void;
  /** Kennung, unter der das Feld den Fokus bekommen kann */
  focusKey?: string;
  after?: ReactNode;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? props.value;
  const v = cleanName(shown);
  // Leer heißt bei festen Feldern: wieder der Name ab Werk. Auch der darf nicht doppelt sein.
  const target = v || (props.allowEmpty ? props.placeholder ?? "" : "");
  const dup = draft != null && target !== "" && props.taken(target);
  const empty = draft != null && v === "" && !props.allowEmpty;
  const commit = () => {
    if (draft == null) return;
    setDraft(null);
    if (dup || empty || v === props.value) return;
    props.onCommit(v);
  };
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  const editing = draft != null;
  useEffect(() => (editing ? onLeave(() => commitRef.current()) : undefined), [editing]);
  useEffect(() => () => commitRef.current(), []);
  const bad = dup || empty;
  const hint = dup ? `„${target}“ hat schon ein anderes Feld.` : empty ? "Ein eigenes Feld braucht einen Namen." : props.hint;
  return (
    <div className="ct-row">
      <label className="ct-l" htmlFor={props.id}>{props.label}</label>
      <div className="ct-line">
        <input
          id={props.id} data-fk={props.focusKey} type="text" autoComplete="off" maxLength={CLOSING_LIMITS.name}
          value={shown} placeholder={props.placeholder}
          aria-invalid={bad || undefined} aria-describedby={hint ? `${props.id}-h` : undefined}
          onFocus={() => setDraft(shown)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {props.after}
      </div>
      {hint && <p id={`${props.id}-h`} className={`ct-hint${bad ? " bad" : ""}`}>{hint}</p>}
    </div>
  );
}

/** Die Begriffe als Dialog, etwa aus der Tagesplanung. */
export function ClosingDialog({ onClose, focusAdd }: { onClose: () => void; focusAdd?: boolean }) {
  return (
    <Modal title="Begriffe für deine Abschlüsse" onClose={onClose} className="ct-dlg">
      <div className="ct-body">
        <ClosingTerms focusAdd={focusAdd} />
      </div>
      <div className="dlg-f">
        <button type="button" className="btn" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Fertig</button>
      </div>
    </Modal>
  );
}
