"use client";

/**
 * Widget „Sonstiges“: eigene Felder für Lebensbereiche, Notizen und
 * Überschriften. Plus legt ein Feld an, Antippen öffnet es zum Bearbeiten.
 * Jede Änderung wird sofort gespeichert (lib/store/local.ts), ein leeres Feld
 * ohne Überschrift nie.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import type { Tone } from "@/lib/dashboard/glance";
import type { WidgetSize } from "@/lib/dashboard/tiles";
import { num } from "@/lib/domain/format";
import {
  MISC_ICON_NAMES, MISC_ICONS, MISC_LIMITS, MISC_SUGGESTIONS, miscTitle, newMiscId, SCORE_MAX,
  type MiscBoard, type MiscField,
} from "@/lib/domain/misc";
import { useStore } from "@/lib/store/hooks";
import * as store from "@/lib/store/local";
import { Modal, NoteField, TextField } from "../ui";
import { TONE_COLOR, ToneRing } from "./Glance";
import { CHECK, MiscGlyph, PLUS, WidgetGlyph } from "./icons";

/** Farbe einer Bewertung: ab 7 grün, ab 4 türkis, darunter Hinweis; ohne Bewertung neutral. */
export const scoreTone = (s: number | null): Tone => (s == null ? "neutral" : s >= 7 ? "good" : s >= 4 ? "teal" : "warn");
const scoreText = (s: number | null) => (s == null ? "ohne Bewertung" : `${num(s)} von ${SCORE_MAX}`);
/** Plätze in klein und mittel; passt nicht alles hinein, zeigt der letzte Platz „+n“. */
const CELLS: Record<WidgetSize, number> = { s: 4, m: 4, l: MISC_LIMITS.fields };

type Editing = { field: MiscField | null } | null;
type Gone = { field: MiscField; at: number } | null;

/** Das Widget auf dem Dashboard, in allen drei Größen. */
export function MiscWidget({ board, size, onOpen }: { board: MiscBoard; size: WidgetSize; onOpen: () => void }) {
  const id = useId();
  const [edit, setEdit] = useState<Editing>(null);
  const [gone, setGone] = useState<Gone>(null);
  const title = miscTitle(board);
  const full = board.fields.length >= MISC_LIMITS.fields;
  const shown = board.fields.length > CELLS[size] ? board.fields.slice(0, CELLS[size] - 1) : board.fields;
  const more = board.fields.length - shown.length;
  return (
    <section className={`widget misc w-${size}`} aria-labelledby={id}>
      <div className="w-h">
        <span className="w-ic"><WidgetGlyph icon="spark" /></span>
        <h2 id={id}>{title}</h2>
        {board.fields.length > 0 && <AddButton full={full} onClick={() => setEdit({ field: null })} />}
      </div>
      {board.fields.length ? (
        <ul className={`mf mf-${size}`}>
          {shown.map((f) => (
            <li key={f.id}><FieldButton f={f} size={size} onClick={() => setEdit({ field: f })} /></li>
          ))}
          {more > 0 && (
            <li>
              <button type="button" className="mf-more" onClick={onOpen} aria-label={`${num(more)} weitere Felder anzeigen`}>+{num(more)}</button>
            </li>
          )}
        </ul>
      ) : (
        <button type="button" className="mf-empty" onClick={() => setEdit({ field: null })}>
          <span className="mf-empty-ic" aria-hidden="true">{PLUS}</span>
          <span>Lebensbereich oder Notiz hinzufügen</span>
        </button>
      )}
      <Undo gone={gone} onDone={() => setGone(null)} />
      <button type="button" className="w-open" aria-label={`${title} öffnen`} onClick={onOpen} />
      {edit && (
        <FieldEditor
          field={edit.field}
          onClose={() => setEdit(null)}
          onDelete={(f, at) => {
            setEdit(null);
            setGone({ field: f, at });
          }}
        />
      )}
    </section>
  );
}

/** Details im Dialog: eigene Überschrift des Widgets und alle Felder groß. */
export function MiscDetails({ board }: { board: MiscBoard }) {
  const [edit, setEdit] = useState<Editing>(null);
  const [gone, setGone] = useState<Gone>(null);
  const full = board.fields.length >= MISC_LIMITS.fields;
  return (
    <div className="cb mf-details">
      <TextField
        label="Überschrift des Widgets" value={board.title} placeholder="Sonstiges" maxLength={MISC_LIMITS.title}
        onCommit={(v) => store.setMiscTitle(v)}
      />
      <ul className="mf mf-l">
        {board.fields.map((f) => (
          <li key={f.id}><FieldButton f={f} size="l" onClick={() => setEdit({ field: f })} /></li>
        ))}
        <li>
          <button type="button" className="mf-addcard" disabled={full} onClick={() => setEdit({ field: null })}>
            <span aria-hidden="true">{PLUS}</span>
            {full ? `Höchstens ${num(MISC_LIMITS.fields)} Felder` : "Feld hinzufügen"}
          </button>
        </li>
      </ul>
      <Undo gone={gone} onDone={() => setGone(null)} />
      {edit && (
        <FieldEditor
          field={edit.field}
          onClose={() => setEdit(null)}
          onDelete={(f, at) => {
            setEdit(null);
            setGone({ field: f, at });
          }}
        />
      )}
    </div>
  );
}

function AddButton({ full, onClick }: { full: boolean; onClick: () => void }) {
  return (
    <button
      type="button" className="w-act" aria-label="Feld hinzufügen" title={full ? `Höchstens ${num(MISC_LIMITS.fields)} Felder` : "Feld hinzufügen"}
      disabled={full} onClick={onClick}
    >
      {PLUS}
    </button>
  );
}

/** Nach dem Löschen: kurz zurückholen, an den alten Platz. Der Fokus springt auf „Rückgängig“. */
function Undo({ gone, onDone }: { gone: Gone; onDone: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (gone) ref.current?.focus();
  }, [gone]);
  if (!gone) return null;
  return (
    <p className="mf-undo" role="status">
      „{gone.field.title}“ gelöscht.{" "}
      <button
        ref={ref} type="button" className="linkbtn"
        onClick={() => {
          store.saveMiscField(gone.field, gone.at);
          onDone();
        }}
      >
        Rückgängig
      </button>
    </p>
  );
}

/** Symbol im Ring der Bewertung; die Größe kommt aus dem CSS (--rs), je nach Platz. */
function FieldIcon({ f }: { f: MiscField }) {
  const tone = scoreTone(f.score);
  return (
    <span className={`mf-ring t-${tone}`}>
      <ToneRing p={f.score == null ? null : f.score / SCORE_MAX} size={40} stroke={3.6} tone={tone} />
      <MiscGlyph icon={f.icon} />
    </span>
  );
}

function FieldButton({ f, size, onClick }: { f: MiscField; size: WidgetSize; onClick: () => void }) {
  const tone = scoreTone(f.score);
  const say = `${f.title}, ${MISC_ICON_NAMES[f.icon]}, ${scoreText(f.score)}${f.note ? ", mit Notiz" : ""}`;
  if (size === "s") {
    return (
      <button type="button" className="mf-chip" onClick={onClick} aria-label={say}>
        <FieldIcon f={f} />
        <span className="mf-t">{f.title}</span>
      </button>
    );
  }
  if (size === "m") {
    return (
      <button type="button" className="mf-row" onClick={onClick} aria-label={say}>
        <FieldIcon f={f} />
        <span className="mf-b">
          <span className="mf-t">{f.title}</span>
          {f.score != null ? (
            <span className="gl-bar" aria-hidden="true"><i style={{ width: `${(f.score / SCORE_MAX) * 100}%`, background: TONE_COLOR[tone] }} /></span>
          ) : f.note ? <span className="mf-n1">{f.note}</span> : null}
        </span>
        {f.score != null && <span className="mf-v">{num(f.score)}<small>/{SCORE_MAX}</small></span>}
      </button>
    );
  }
  return (
    <button type="button" className="mf-card" onClick={onClick} aria-label={say}>
      <span className="mf-card-h">
        <FieldIcon f={f} />
        <span className="mf-t">{f.title}</span>
        {f.score != null && <span className="mf-v">{num(f.score)}<small>/{SCORE_MAX}</small></span>}
      </span>
      {f.score != null && <span className="gl-bar" aria-hidden="true"><i style={{ width: `${(f.score / SCORE_MAX) * 100}%`, background: TONE_COLOR[tone] }} /></span>}
      {f.note && <span className="mf-n">{f.note}</span>}
    </button>
  );
}

/**
 * Ein Feld bearbeiten oder anlegen. Gespeichert wird bei jeder Änderung,
 * sobald das Feld eine Überschrift hat; vorher bleibt alles nur im Dialog.
 */
function FieldEditor({ field, onClose, onDelete }: { field: MiscField | null; onClose: () => void; onDelete: (f: MiscField, at: number) => void }) {
  const s = useStore();
  const [f, setF] = useState<MiscField>(() => field ?? { id: newMiscId(), icon: "note", title: "", note: "", score: null });
  const cur = useRef(f);
  const deleted = useRef(false);
  const [scale, setScale] = useState(field ? field.score != null : true);
  const iconsId = useId();
  const noteId = useId();
  const scaleId = useId();
  const list = s?.state.data.misc.fields ?? [];
  const saved = list.some((x) => x.id === f.id);
  const put = (next: MiscField) => {
    if (deleted.current) return;
    cur.current = next;
    setF(next);
    if (next.title.trim()) store.saveMiscField(next);
  };
  const close = (e: MouseEvent<HTMLElement>) => e.currentTarget.closest("dialog")?.close();
  const used = new Set(list.map((x) => x.title.toLowerCase()));
  const suggestions = MISC_SUGGESTIONS.filter((x) => !used.has(x.title.toLowerCase()));
  return (
    <Modal title={f.title || "Neues Feld"} size="narrow" className="mf-dlg" onClose={onClose}>
      <div className="cb mf-ed">
        {!saved && suggestions.length > 0 && (
          <div className="mf-sug" role="group" aria-label="Vorschläge">
            {suggestions.map((x) => (
              <button
                key={x.title} type="button" className="mf-sug-b" aria-pressed={f.title === x.title}
                onClick={() => {
                  put({ ...cur.current, title: x.title, icon: x.icon });
                  setScale(x.scored);
                }}
              >
                <MiscGlyph icon={x.icon} size={18} />
                {x.title}
              </button>
            ))}
          </div>
        )}
        <TextField
          label="Überschrift" value={f.title} required maxLength={MISC_LIMITS.fieldTitle} placeholder="z. B. Gesundheit oder Ziele 2027"
          onCommit={(v) => put({ ...cur.current, title: v })}
        />
        <fieldset className="mf-icons">
          <legend className="fl" id={iconsId}>Symbol</legend>
          <div className="mf-icon-grid">
            {MISC_ICONS.map((ic) => (
              <label key={ic} className="mf-ic" title={MISC_ICON_NAMES[ic]}>
                <input type="radio" name={iconsId} value={ic} checked={f.icon === ic} onChange={() => put({ ...cur.current, icon: ic })} />
                <MiscGlyph icon={ic} size={20} />
                <span className="sr-only">{MISC_ICON_NAMES[ic]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mf-scale">
          <span className="fl" id={scaleId}>Bewertung</span>
          {scale ? (
            <div className={`mf-range${f.score == null ? " unset" : ""}`}>
              <input
                type="range" min={0} max={SCORE_MAX} step={1} value={f.score ?? 5} aria-labelledby={scaleId}
                // Füllung der Spur bis zum Griff (Chromium/Safari; Firefox zeichnet sie selbst); ohne Bewertung keine.
                style={{ "--p": `${((f.score ?? 0) / SCORE_MAX) * 100}%` } as CSSProperties}
                aria-valuetext={f.score == null ? "noch nicht bewertet" : scoreText(f.score)}
                onChange={(e) => put({ ...cur.current, score: Number(e.target.value) })}
                // Ein Tipp auf die Mitte ändert den Wert nicht; er zählt trotzdem als Bewertung.
                onPointerUp={(e) => {
                  if (cur.current.score == null) put({ ...cur.current, score: Number(e.currentTarget.value) });
                }}
              />
              <b className={`mf-score t-${scoreTone(f.score)}`}>{f.score == null ? "–" : num(f.score)}<small> / {SCORE_MAX}</small></b>
              <button
                type="button" className="linkbtn"
                onClick={() => {
                  put({ ...cur.current, score: null });
                  setScale(false);
                }}
              >
                Ohne Bewertung
              </button>
            </div>
          ) : (
            <button type="button" className="btn sec sm" onClick={() => setScale(true)}>Bewerten, 0 bis {SCORE_MAX}</button>
          )}
        </div>
        <label className="fl" htmlFor={noteId}>Notiz</label>
        <NoteField
          id={noteId} label="Notiz" initial={f.note} maxLength={MISC_LIMITS.note} placeholder="Gedanken, Ziele, nächste Schritte"
          onSave={(v) => put({ ...cur.current, note: v })}
        />
      </div>
      <div className="dlg-f mf-foot">
        {saved && (
          <button
            type="button" className="btn sec danger"
            onClick={(e) => {
              const at = list.findIndex((x) => x.id === cur.current.id);
              const gone = cur.current;
              deleted.current = true;
              store.removeMiscField(gone.id);
              onDelete(gone, at);
              e.currentTarget.closest("dialog")?.close();
            }}
          >
            Löschen
          </button>
        )}
        <span className="mf-saved" role="status">
          {saved ? <><span aria-hidden="true">{CHECK}</span> Gespeichert</> : "Gespeichert wird, sobald das Feld eine Überschrift hat."}
        </span>
        <button type="button" className="btn" onClick={close}>Fertig</button>
      </div>
    </Modal>
  );
}
